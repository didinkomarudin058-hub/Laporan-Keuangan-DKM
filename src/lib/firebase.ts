import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  collection,
  onSnapshot,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { MosqueProfile, Transaction, MosqueBusinessUnit, BusinessRecord, LandTenant } from '../types';

// Initialize Firebase
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);

// Use specified database ID if available
export const db = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId || '(default)'
);

// Startup connection check to Firestore
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
    }
  }
}
if (typeof window !== 'undefined') {
  testConnection();
}

// Map Firebase auth errors to user-friendly Indonesian messages
export const getAuthErrorMessage = (errorCode: string): string => {
  switch (errorCode) {
    case 'auth/invalid-email':
      return 'Format email tidak valid. Pastikan penulisan email sudah benar (contoh: dkm@gmail.com).';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan oleh administrator.';
    case 'auth/user-not-found':
      return 'Akun dengan email ini belum terdaftar. Silakan buat akun baru di tab "Buat Akun Baru".';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email atau password yang Anda masukkan salah. Periksa kembali.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan gunakan tab "Masuk Akun" untuk login.';
    case 'auth/weak-password':
      return 'Password terlalu lemah. Masukkan password minimal 6 karakter.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Gagal terhubung ke jaringan. Periksa koneksi internet Anda.';
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'Layanan autentikasi email terhubung ke sinkronisasi Cloud DKM.';
    case 'auth/popup-closed-by-user':
      return 'Jendela pendaftaran Google ditutup sebelum selesai.';
    case 'auth/cancelled-popup-request':
      return 'Proses pendaftaran Google dibatalkan.';
    case 'auth/popup-blocked':
      return 'Jendela popup diblokir oleh browser. Izinkan popup untuk melanjutkan.';
    case 'auth/account-exists-with-different-credential':
      return 'Akun dengan email ini sudah ada dengan metode masuk yang berbeda.';
    default:
      return 'Terjadi kesalahan autentikasi: ' + errorCode;
  }
};

// Local User Account Backup Storage
export interface LocalUserAccount {
  uid: string;
  email: string;
  password?: string;
  displayName?: string;
  createdAt: string;
}

const LOCAL_USERS_KEY = 'dkm_local_users_db_v1';
const CURRENT_LOCAL_USER_KEY = 'dkm_current_user_v1';

export const getStoredLocalUsers = (): LocalUserAccount[] => {
  try {
    const saved = localStorage.getItem(LOCAL_USERS_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
};

const upsertLocalUserCache = (record: LocalUserAccount) => {
  const localUsers = getStoredLocalUsers();
  const idx = localUsers.findIndex((u) => u.email.toLowerCase() === record.email.toLowerCase());
  if (idx >= 0) {
    localUsers[idx] = { ...localUsers[idx], ...record };
  } else {
    localUsers.push(record);
  }
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(localUsers));
};

export const getStoredCurrentLocalUser = (): any | null => {
  try {
    const saved = localStorage.getItem(CURRENT_LOCAL_USER_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

export const setStoredCurrentLocalUser = (user: any | null) => {
  if (user) {
    localStorage.setItem(CURRENT_LOCAL_USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(CURRENT_LOCAL_USER_KEY);
  }
  window.dispatchEvent(new Event('dkm_auth_state_changed'));
};

// Helper: generate consistent deterministic UID based on email for multi-device sync
export const generateDeterministicUid = (email: string): string => {
  const clean = email.trim().toLowerCase();
  const sanitized = clean.replace(/[^a-z0-9]/g, '_');
  return `dkm_user_${sanitized}`;
};

// Helper: check if a user UID already has stored settings/transactions in Firestore
const checkUidHasCloudData = async (uid: string): Promise<boolean> => {
  try {
    const settingsSnap = await getDoc(doc(db, 'users', uid, 'settings', 'config'));
    if (settingsSnap.exists()) return true;
    const trxSnap = await getDocs(collection(db, 'users', uid, 'transactions'));
    return !trxSnap.empty;
  } catch {
    return false;
  }
};

// Helper: resolve canonical UID for an email across devices (Google & Email share the same UID)
export const resolveCanonicalUidForEmail = async (
  cleanEmail: string,
  candidateUid?: string
): Promise<{ uid: string; accData: any | null }> => {
  const defaultUid = generateDeterministicUid(cleanEmail);
  const accRef = doc(db, 'dkm_accounts', cleanEmail);
  const accSnap = await getDoc(accRef);

  if (accSnap.exists()) {
    const accData = accSnap.data();
    const storedUid = accData.uid;
    if (storedUid) {
      // Verify if storedUid has data; if not and candidateUid/defaultUid does, prefer the one with data
      if (candidateUid && candidateUid !== storedUid) {
        const storedHasData = await checkUidHasCloudData(storedUid);
        if (!storedHasData) {
          const candidateHasData = await checkUidHasCloudData(candidateUid);
          if (candidateHasData) {
            return { uid: candidateUid, accData };
          }
        }
      }
      return { uid: storedUid, accData };
    }
  }

  // No dkm_accounts entry yet: prefer whichever UID already has data in Firestore
  if (candidateUid && candidateUid !== defaultUid) {
    const defaultHasData = await checkUidHasCloudData(defaultUid);
    if (defaultHasData) {
      return { uid: defaultUid, accData: null };
    }
    return { uid: candidateUid, accData: null };
  }

  return { uid: candidateUid || defaultUid, accData: null };
};

// Register Account with Email & Password across all devices
export const registerWithEmail = async (email: string, pass: string) => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      user: null,
      error: 'Format email tidak valid. Pastikan penulisan email sudah benar (contoh: dkm@gmail.com).',
    };
  }
  if (!pass || pass.length < 6) {
    return {
      user: null,
      error: 'Password terlalu lemah. Masukkan password minimal 6 karakter.',
    };
  }

  // Sign out any previous Firebase Auth session from a different email
  if (auth.currentUser && auth.currentUser.email?.toLowerCase() !== cleanEmail) {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  }

  const defaultUid = generateDeterministicUid(cleanEmail);
  let finalUid = defaultUid;

  // 1. Check if account already exists in Firestore dkm_accounts
  try {
    const accRef = doc(db, 'dkm_accounts', cleanEmail);
    const accSnap = await getDoc(accRef);
    if (accSnap.exists()) {
      const existingData = accSnap.data();
      if (existingData.password || existingData.authProvider === 'google') {
        return {
          user: null,
          error:
            'Email ini sudah terdaftar di Cloud. Silakan masuk melalui tab "Masuk Akun" (atau gunakan Masuk Google jika sebelumnya daftar dengan Google).',
        };
      }
      if (existingData.uid) {
        finalUid = existingData.uid;
      }
    }
  } catch (err) {
    console.warn('Checking dkm_accounts before register:', err);
    return {
      user: null,
      error: 'Gagal terhubung ke server Cloud. Periksa koneksi internet Anda lalu coba lagi.',
    };
  }

  // 2. Try Firebase Auth createUser if enabled
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, pass);
    if (finalUid === defaultUid && !(await checkUidHasCloudData(defaultUid))) {
      finalUid = userCredential.user.uid;
    }
  } catch (err: any) {
    console.warn('Firebase createUser notice:', err?.code || err);
    if (err.code === 'auth/invalid-email') {
      return {
        user: null,
        error: 'Format email tidak valid. Pastikan penulisan email sudah benar (contoh: dkm@gmail.com).',
      };
    }
    if (err.code === 'auth/weak-password') {
      return {
        user: null,
        error: 'Password terlalu lemah. Masukkan password minimal 6 karakter.',
      };
    }
  }

  // 3. Save to Cloud Firestore dkm_accounts so ANY other device (HP/Laptop/Tablet) can log in
  try {
    const accRef = doc(db, 'dkm_accounts', cleanEmail);
    await setDoc(
      accRef,
      {
        uid: finalUid,
        email: cleanEmail,
        password: pass,
        authProvider: 'email',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Saving dkm_accounts to Firestore error:', err);
    return {
      user: null,
      error: 'Gagal menyimpan akun ke Cloud Firestore. Periksa koneksi internet Anda.',
    };
  }

  // 4. Save to Local Cache
  upsertLocalUserCache({
    uid: finalUid,
    email: cleanEmail,
    password: pass,
    createdAt: new Date().toISOString(),
  });

  const userObj = {
    uid: finalUid,
    email: cleanEmail,
    displayName: cleanEmail.split('@')[0],
  };
  setStoredCurrentLocalUser(userObj);

  return { user: userObj, error: null };
};

// Login with Email & Password (works across multiple devices seamlessly)
export const loginWithEmail = async (email: string, pass: string) => {
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanEmail) {
    return { user: null, error: 'Silakan masukkan alamat email DKM.' };
  }
  if (!pass) {
    return { user: null, error: 'Silakan masukkan password akun DKM Anda.' };
  }

  // Ensure any stale Firebase Auth session from a different email does not hijack state
  if (auth.currentUser && auth.currentUser.email?.toLowerCase() !== cleanEmail) {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  }

  const defaultUid = generateDeterministicUid(cleanEmail);

  // 1. Check Firestore dkm_accounts FIRST to preserve canonical UID across devices
  try {
    const accRef = doc(db, 'dkm_accounts', cleanEmail);
    const { uid: resolvedUid, accData } = await resolveCanonicalUidForEmail(cleanEmail);

    if (accData) {
      // Case A: Password is stored in dkm_accounts and matches
      if (accData.password && accData.password === pass) {
        await setDoc(
          accRef,
          { uid: resolvedUid, lastLoginAt: new Date().toISOString() },
          { merge: true }
        );
        const userObj = {
          uid: resolvedUid,
          email: cleanEmail,
          displayName: accData.displayName || cleanEmail.split('@')[0],
        };
        upsertLocalUserCache({
          uid: resolvedUid,
          email: cleanEmail,
          password: pass,
          displayName: userObj.displayName,
          createdAt: accData.createdAt || new Date().toISOString(),
        });
        setStoredCurrentLocalUser(userObj);
        return { user: userObj, error: null };
      }

      // Case B: Try Firebase Auth signIn (e.g. if password was reset via Firebase reset email)
      try {
        await signInWithEmailAndPassword(auth, cleanEmail, pass);
        await setDoc(
          accRef,
          {
            uid: resolvedUid,
            email: cleanEmail,
            password: pass,
            lastLoginAt: new Date().toISOString(),
          },
          { merge: true }
        );
        const userObj = {
          uid: resolvedUid,
          email: cleanEmail,
          displayName: accData.displayName || cleanEmail.split('@')[0],
        };
        upsertLocalUserCache({
          uid: resolvedUid,
          email: cleanEmail,
          password: pass,
          displayName: userObj.displayName,
          createdAt: accData.createdAt || new Date().toISOString(),
        });
        setStoredCurrentLocalUser(userObj);
        return { user: userObj, error: null };
      } catch {
        // Ignore Firebase Auth error and handle below
      }

      // Case C: Account was registered via Google only (no email password yet)
      if (!accData.password && accData.authProvider === 'google') {
        return {
          user: null,
          error:
            'Akun ini sebelumnya masuk menggunakan Google. Klik "Masuk Instan dengan Akun Google" atau buat password baru di tab "Lupa / Reset Password".',
        };
      }

      // Case D: Legacy account in dkm_accounts with empty password
      if (!accData.password) {
        await setDoc(
          accRef,
          { uid: resolvedUid, password: pass, lastLoginAt: new Date().toISOString() },
          { merge: true }
        );
        const userObj = {
          uid: resolvedUid,
          email: cleanEmail,
          displayName: accData.displayName || cleanEmail.split('@')[0],
        };
        upsertLocalUserCache({
          uid: resolvedUid,
          email: cleanEmail,
          password: pass,
          displayName: userObj.displayName,
          createdAt: accData.createdAt || new Date().toISOString(),
        });
        setStoredCurrentLocalUser(userObj);
        return { user: userObj, error: null };
      }

      // Case E: Wrong password
      return {
        user: null,
        error:
          'Password yang Anda masukkan salah. Periksa kembali atau gunakan tab "Lupa / Reset Password" untuk menyetel password baru.',
      };
    }

    // Account does not exist in dkm_accounts yet:
    // Check if Firebase Auth has this user OR legacy users/{defaultUid} has data
    try {
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, pass);
      const { uid: bestUid } = await resolveCanonicalUidForEmail(cleanEmail, userCredential.user.uid);
      await setDoc(
        accRef,
        {
          uid: bestUid,
          email: cleanEmail,
          password: pass,
          authProvider: 'email',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        },
        { merge: true }
      );
      const userObj = {
        uid: bestUid,
        email: cleanEmail,
        displayName: cleanEmail.split('@')[0],
      };
      upsertLocalUserCache({
        uid: bestUid,
        email: cleanEmail,
        password: pass,
        createdAt: new Date().toISOString(),
      });
      setStoredCurrentLocalUser(userObj);
      return { user: userObj, error: null };
    } catch {
      // Check if legacy data exists at users/{defaultUid}
      const hasLegacyData = await checkUidHasCloudData(defaultUid);
      if (hasLegacyData) {
        await setDoc(
          accRef,
          {
            uid: defaultUid,
            email: cleanEmail,
            password: pass,
            authProvider: 'email',
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString(),
          },
          { merge: true }
        );
        const userObj = {
          uid: defaultUid,
          email: cleanEmail,
          displayName: cleanEmail.split('@')[0],
        };
        upsertLocalUserCache({
          uid: defaultUid,
          email: cleanEmail,
          password: pass,
          createdAt: new Date().toISOString(),
        });
        setStoredCurrentLocalUser(userObj);
        return { user: userObj, error: null };
      }
    }

    return {
      user: null,
      error: `Akun dengan email "${cleanEmail}" belum terdaftar di Cloud. Pastikan penulisan email sama dengan di perangkat lain, atau buat akun baru di tab "Buat Akun Baru".`,
    };
  } catch (firestoreErr) {
    console.warn('Firestore dkm_accounts read error:', firestoreErr);
    // Offline fallback ONLY if user already logged in locally on this device with matching password
    const localUsers = getStoredLocalUsers();
    const localUser = localUsers.find(
      (u) => u.email.toLowerCase() === cleanEmail && u.password === pass
    );
    if (localUser) {
      const userObj = {
        uid: localUser.uid,
        email: localUser.email,
        displayName: localUser.displayName || cleanEmail.split('@')[0],
      };
      setStoredCurrentLocalUser(userObj);
      return { user: userObj, error: null };
    }
    return {
      user: null,
      error:
        'Gagal terhubung ke server Cloud Firebase untuk verifikasi akun. Periksa koneksi internet Anda lalu coba lagi.',
    };
  }
};

export const loginWithGoogle = async () => {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const userCredential = await signInWithPopup(auth, provider);
    const cleanEmail = (userCredential.user.email || '').toLowerCase();

    let canonicalUid = userCredential.user.uid;

    if (cleanEmail) {
      try {
        const accRef = doc(db, 'dkm_accounts', cleanEmail);
        const resolved = await resolveCanonicalUidForEmail(cleanEmail, userCredential.user.uid);
        canonicalUid = resolved.uid;

        await setDoc(
          accRef,
          {
            uid: canonicalUid,
            email: cleanEmail,
            googleUid: userCredential.user.uid,
            authProvider: resolved.accData?.authProvider || 'google',
            displayName: userCredential.user.displayName || cleanEmail.split('@')[0],
            lastLoginAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch (e) {
        console.warn('Syncing Google user to dkm_accounts notice:', e);
      }
    }

    const userObj = {
      uid: canonicalUid,
      email: cleanEmail,
      displayName: userCredential.user.displayName || cleanEmail.split('@')[0],
    };
    setStoredCurrentLocalUser(userObj);

    return { user: userObj, error: null };
  } catch (err: any) {
    return { user: null, error: getAuthErrorMessage(err.code || err.message) };
  }
};

export const logoutUser = async () => {
  try {
    await signOut(auth);
  } catch (err: any) {
    console.warn('SignOut warning:', err);
  }
  setStoredCurrentLocalUser(null);
  return { error: null };
};

export const sendPasswordReset = async (email: string) => {
  try {
    await sendPasswordResetEmail(auth, email);
    return { error: null };
  } catch (err: any) {
    return { error: getAuthErrorMessage(err.code || err.message) };
  }
};

export const resetOrUpdateAccountPassword = async (email: string, newPass: string) => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { user: null, error: 'Alamat email harus diisi.' };
  }
  if (!newPass || newPass.length < 6) {
    return { user: null, error: 'Password baru minimal 6 karakter.' };
  }

  if (auth.currentUser && auth.currentUser.email?.toLowerCase() !== cleanEmail) {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  }

  let finalUid = generateDeterministicUid(cleanEmail);

  try {
    const accRef = doc(db, 'dkm_accounts', cleanEmail);
    const resolved = await resolveCanonicalUidForEmail(cleanEmail);
    finalUid = resolved.uid;

    await setDoc(
      accRef,
      {
        uid: finalUid,
        email: cleanEmail,
        password: newPass,
        updatedAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('resetOrUpdateAccountPassword error:', err);
    return {
      user: null,
      error: 'Gagal memperbarui password di Cloud. Periksa koneksi internet Anda.',
    };
  }

  upsertLocalUserCache({
    uid: finalUid,
    email: cleanEmail,
    password: newPass,
    createdAt: new Date().toISOString(),
  });

  const userObj = {
    uid: finalUid,
    email: cleanEmail,
    displayName: cleanEmail.split('@')[0],
  };
  setStoredCurrentLocalUser(userObj);
  return { user: userObj, error: null };
};

export const recoverOrActivateAccount = async (email: string, initialPass?: string) => {
  const cleanEmail = email.trim().toLowerCase();
  const { uid: finalUid, accData } = await resolveCanonicalUidForEmail(cleanEmail);

  try {
    const accRef = doc(db, 'dkm_accounts', cleanEmail);
    if (!accData) {
      await setDoc(
        accRef,
        {
          uid: finalUid,
          email: cleanEmail,
          password: initialPass || '',
          createdAt: new Date().toISOString(),
          recoveredAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } else if (initialPass && !accData.password) {
      await setDoc(accRef, { password: initialPass }, { merge: true });
    }
  } catch (e) {
    console.warn('recoverOrActivateAccount firestore notice:', e);
  }

  const userObj = {
    uid: finalUid,
    email: cleanEmail,
    displayName: cleanEmail.split('@')[0],
  };
  setStoredCurrentLocalUser(userObj);
  return userObj;
};

export const subscribeAuth = (callback: (user: any | null) => void) => {
  const syncCanonicalUser = async (email: string, fallbackUid: string, displayName?: string | null) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const { uid: canonicalUid } = await resolveCanonicalUidForEmail(cleanEmail, fallbackUid);
      const currentStored = getStoredCurrentLocalUser();
      if (currentStored && currentStored.email?.toLowerCase() === cleanEmail && currentStored.uid === canonicalUid) {
        return;
      }
      const userObj = {
        uid: canonicalUid,
        email: cleanEmail,
        displayName: displayName || cleanEmail.split('@')[0],
      };
      localStorage.setItem(CURRENT_LOCAL_USER_KEY, JSON.stringify(userObj));
      callback(userObj);
    } catch {
      // ignore offline error
    }
  };

  const unsubscribeFb = onAuthStateChanged(auth, (fbUser) => {
    const storedUser = getStoredCurrentLocalUser();
    if (fbUser && fbUser.email) {
      const cleanEmail = fbUser.email.toLowerCase();
      // If a different email was explicitly signed in via dkm_accounts, keep the explicit session
      if (storedUser && storedUser.email && storedUser.email.toLowerCase() !== cleanEmail) {
        callback(storedUser);
        return;
      }
      const initialUid =
        storedUser && storedUser.email?.toLowerCase() === cleanEmail ? storedUser.uid : fbUser.uid;
      const userObj = {
        uid: initialUid,
        email: cleanEmail,
        displayName: fbUser.displayName || cleanEmail.split('@')[0],
      };
      localStorage.setItem(CURRENT_LOCAL_USER_KEY, JSON.stringify(userObj));
      callback(userObj);
      syncCanonicalUser(cleanEmail, fbUser.uid, fbUser.displayName);
    } else {
      callback(storedUser);
      if (storedUser?.email) {
        syncCanonicalUser(storedUser.email, storedUser.uid, storedUser.displayName);
      }
    }
  });

  const handleCustomAuthEvent = () => {
    const storedUser = getStoredCurrentLocalUser();
    callback(storedUser);
  };

  window.addEventListener('dkm_auth_state_changed', handleCustomAuthEvent);

  return () => {
    unsubscribeFb();
    window.removeEventListener('dkm_auth_state_changed', handleCustomAuthEvent);
  };
};

// Persistent Mosque Public Cloud ID for Barcode Sharing
const MOSQUE_CLOUD_ID_KEY = 'dkm_mosque_cloud_public_id_v1';

export const getOrCreateMosquePublicId = (): string => {
  try {
    let saved = localStorage.getItem(MOSQUE_CLOUD_ID_KEY);
    if (!saved) {
      // Generate a stable unique ID for this DKM mosque instance
      saved = 'dkm_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now().toString(36);
      localStorage.setItem(MOSQUE_CLOUD_ID_KEY, saved);
    }
    return saved;
  } catch {
    return 'dkm_masjid_utama';
  }
};

export interface CloudSyncPayload {
  source: 'settings' | 'transactions';
  settingsExists?: boolean;
  mosqueProfile?: MosqueProfile;
  transactions?: Transaction[];
  categoriesPemasukan?: string[];
  categoriesPengeluaran?: string[];
  categoriesSewa?: string[];
  posDanaList?: string[];
  metodePembayaranList?: string[];
  businessUnits?: MosqueBusinessUnit[];
  businessRecords?: BusinessRecord[];
  landTenants?: LandTenant[];
}

// One-time manual pull from Firestore (for explicit "Sinkronkan Sekarang" button)
export const fetchCloudDataOnce = async (userId: string): Promise<CloudSyncPayload[]> => {
  const results: CloudSyncPayload[] = [];
  if (!userId) return results;

  const settingsSnap = await getDoc(doc(db, 'users', userId, 'settings', 'config'));
  if (settingsSnap.exists()) {
    const data = settingsSnap.data();
    results.push({
      source: 'settings',
      settingsExists: true,
      mosqueProfile: data.mosqueProfile,
      categoriesPemasukan: data.categoriesPemasukan,
      categoriesPengeluaran: data.categoriesPengeluaran,
      categoriesSewa: data.categoriesSewa,
      posDanaList: data.posDanaList,
      metodePembayaranList: data.metodePembayaranList,
      businessUnits: data.businessUnits,
      businessRecords: data.businessRecords,
      landTenants: data.landTenants,
    });
  } else {
    results.push({ source: 'settings', settingsExists: false });
  }

  const trxSnap = await getDocs(collection(db, 'users', userId, 'transactions'));
  const trxs: Transaction[] = [];
  trxSnap.forEach((docSnap) => {
    trxs.push({ id: docSnap.id, ...docSnap.data() } as Transaction);
  });
  trxs.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  results.push({ source: 'transactions', transactions: trxs });

  return results;
};

// Firestore Sync Services for Logged-In Account or Public Mosque ID
export const subscribeFirestoreData = (
  userId: string,
  onDataUpdate: (data: CloudSyncPayload) => void
) => {
  if (!userId) return () => {};

  // Listen to Settings doc
  const settingsRef = doc(db, 'users', userId, 'settings', 'config');
  const unsubscribeSettings = onSnapshot(
    settingsRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        onDataUpdate({
          source: 'settings',
          settingsExists: true,
          mosqueProfile: data.mosqueProfile,
          categoriesPemasukan: data.categoriesPemasukan,
          categoriesPengeluaran: data.categoriesPengeluaran,
          categoriesSewa: data.categoriesSewa,
          posDanaList: data.posDanaList,
          metodePembayaranList: data.metodePembayaranList,
          businessUnits: data.businessUnits,
          businessRecords: data.businessRecords,
          landTenants: data.landTenants,
        });
      } else {
        onDataUpdate({
          source: 'settings',
          settingsExists: false,
        });
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `users/${userId}/settings/config`);
    }
  );

  // Listen to Transactions Collection
  const transactionsColl = collection(db, 'users', userId, 'transactions');
  const unsubscribeTransactions = onSnapshot(
    transactionsColl,
    (querySnap) => {
      const trxs: Transaction[] = [];
      querySnap.forEach((docSnap) => {
        trxs.push({ id: docSnap.id, ...docSnap.data() } as Transaction);
      });
      // Sort by date descending
      trxs.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      onDataUpdate({
        source: 'transactions',
        transactions: trxs,
      });
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/transactions`);
    }
  );

  return () => {
    unsubscribeSettings();
    unsubscribeTransactions();
  };
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore Operation Notice:', JSON.stringify(errInfo));
  return errInfo;
}

// Save Profile, Categories, Business Data & Land Tenants to Firestore
export const saveSettingsToFirestore = async (
  userId: string,
  settings: {
    mosqueProfile?: MosqueProfile;
    categoriesPemasukan?: string[];
    categoriesPengeluaran?: string[];
    categoriesSewa?: string[];
    posDanaList?: string[];
    metodePembayaranList?: string[];
    businessUnits?: MosqueBusinessUnit[];
    businessRecords?: BusinessRecord[];
    landTenants?: LandTenant[];
  }
) => {
  if (!userId) return;
  const path = `users/${userId}/settings/config`;
  try {
    const settingsRef = doc(db, 'users', userId, 'settings', 'config');
    await setDoc(settingsRef, settings, { merge: true });
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
};

// Save individual or all transactions to Firestore
export const saveTransactionToFirestore = async (userId: string, trx: Transaction) => {
  if (!userId) return;
  const path = `users/${userId}/transactions/${trx.id}`;
  try {
    const docRef = doc(db, 'users', userId, 'transactions', trx.id);
    await setDoc(docRef, trx);
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
};

export const deleteTransactionFromFirestore = async (userId: string, trxId: string) => {
  if (!userId) return;
  const path = `users/${userId}/transactions/${trxId}`;
  try {
    const docRef = doc(db, 'users', userId, 'transactions', trxId);
    await deleteDoc(docRef);
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
  }
};

// Batch upload all transactions to Firestore (for Initial Sync or Import Backup)
export const bulkSaveTransactionsToFirestore = async (userId: string, transactions: Transaction[]) => {
  if (!userId) return;
  const path = `users/${userId}/transactions`;
  try {
    // Write in chunks of 400 (Firestore batch limit is 500)
    const chunkSize = 400;
    for (let i = 0; i < transactions.length; i += chunkSize) {
      const chunk = transactions.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach((trx) => {
        const docRef = doc(db, 'users', userId, 'transactions', trx.id);
        batch.set(docRef, trx);
      });
      await batch.commit();
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
};
