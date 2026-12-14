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
  deleteUser,
  reauthenticateWithPopup,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  getCountFromServer,
  collection,
  collectionGroup,
  query,
  limit,
  onSnapshot,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { MosqueProfile, Transaction, MosqueBusinessUnit, BusinessRecord, LandTenant } from '../types';
import {
  initialTransactions,
  initialLandTenants,
  initialBusinessUnits,
  initialBusinessRecords,
} from '../data/initialData';

// Initialize Firebase
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);

// Use specified database ID if available
export const db = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId || '(default)'
);

export const FIRESTORE_CONSOLE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId || '(default)'}/data?openUpgradeDialog=true`;

let quotaExhaustedUntil = 0;
const quotaListeners = new Set<() => void>();

export const isQuotaError = (err: unknown): boolean => {
  const code = (err as any)?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'resource-exhausted' ||
    /resource-exhausted|Quota exceeded/i.test(msg)
  );
};

export const isFirestoreQuotaExhausted = (): boolean => {
  return Date.now() < quotaExhaustedUntil;
};

export const markFirestoreQuotaExceeded = () => {
  // Pause automatic/background Firestore writes for 5 minutes after hitting daily quota
  quotaExhaustedUntil = Date.now() + 5 * 60 * 1000;
  quotaListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
};

export const onFirestoreQuotaExceeded = (callback: () => void) => {
  quotaListeners.add(callback);
  if (isFirestoreQuotaExhausted()) {
    callback();
  }
  return () => {
    quotaListeners.delete(callback);
  };
};

// Startup connection check to Firestore
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaError(error)) {
      markFirestoreQuotaExceeded();
    } else if (error instanceof Error && error.message.includes('the client is offline')) {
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

const DEMO_TRX_IDS = new Set(initialTransactions.map((t) => t.id));
const DEMO_TENANT_IDS = new Set(initialLandTenants.map((t) => t.id));
const DEMO_UNIT_IDS = new Set(initialBusinessUnits.map((u) => u.id));
const DEMO_RECORD_IDS = new Set(initialBusinessRecords.map((r) => r.id));

interface UidCloudScore {
  uid: string;
  score: number;
  hasSettings: boolean;
  hasCustomProfile: boolean;
  namaMasjid: string;
  alamat: string;
  totalTrxCount: number;
  nonDemoTrxCount: number;
  tenantCount: number;
  nonDemoTenantCount: number;
  nonDemoBusinessCount: number;
  updatedAt?: string;
}

// Score how much real (non-demo) mosque data exists under a Firestore user UID
const scoreUidCloudData = async (uid: string): Promise<UidCloudScore> => {
  let score = 0;
  let hasSettings = false;
  let hasCustomProfile = false;
  let namaMasjid = '';
  let alamat = '';
  let totalTrxCount = 0;
  let nonDemoTrxCount = 0;
  let tenantCount = 0;
  let nonDemoTenantCount = 0;
  let nonDemoBusinessCount = 0;
  let updatedAt: string | undefined;

  try {
    const settingsSnap = await getDoc(doc(db, 'users', uid, 'settings', 'config'));
    if (settingsSnap.exists()) {
      hasSettings = true;
      score += 1;
      const data = settingsSnap.data();
      updatedAt = data.updatedAt;
      const profile = data.mosqueProfile as MosqueProfile | undefined;
      if (profile?.namaMasjid) {
        namaMasjid = profile.namaMasjid.trim();
        alamat = [profile.alamat, profile.kota].filter(Boolean).join(', ');
        if (namaMasjid && !/Al-Barokah/i.test(namaMasjid)) {
          hasCustomProfile = true;
          score += 10000;
        }
      }
      if (Array.isArray(data.landTenants)) {
        tenantCount = data.landTenants.length;
        const customTenants = data.landTenants.filter((t: any) => !DEMO_TENANT_IDS.has(t.id));
        nonDemoTenantCount = customTenants.length;
        score += nonDemoTenantCount * 50;
      }
      if (Array.isArray(data.businessUnits)) {
        const customUnits = data.businessUnits.filter((u: any) => !DEMO_UNIT_IDS.has(u.id));
        nonDemoBusinessCount += customUnits.length;
        score += customUnits.length * 50;
      }
      if (Array.isArray(data.businessRecords)) {
        const customRecords = data.businessRecords.filter((r: any) => !DEMO_RECORD_IDS.has(r.id));
        nonDemoBusinessCount += customRecords.length;
        score += customRecords.length * 50;
      }
    }

    const trxColl = collection(db, 'users', uid, 'transactions');
    try {
      const countSnap = await getCountFromServer(trxColl);
      totalTrxCount = countSnap.data().count || 0;
    } catch {
      totalTrxCount = 0;
    }
    if (totalTrxCount > 0) {
      const sampleSnap = await getDocs(query(trxColl, limit(25)));
      let sampleNonDemo = 0;
      sampleSnap.forEach((d) => {
        if (!DEMO_TRX_IDS.has(d.id)) {
          sampleNonDemo++;
        }
      });
      nonDemoTrxCount =
        sampleSnap.size > 0 && sampleNonDemo === sampleSnap.size
          ? totalTrxCount
          : sampleNonDemo + Math.max(0, totalTrxCount - sampleSnap.size);
    }
    score += nonDemoTrxCount * 100 + totalTrxCount;
  } catch (err) {
    if (isQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
  }

  return {
    uid,
    score,
    hasSettings,
    hasCustomProfile,
    namaMasjid,
    alamat,
    totalTrxCount,
    nonDemoTrxCount,
    tenantCount,
    nonDemoTenantCount,
    nonDemoBusinessCount,
    updatedAt,
  };
};

// Helper: check if a user UID already has stored settings/transactions in Firestore
const checkUidHasCloudData = async (uid: string): Promise<boolean> => {
  const res = await scoreUidCloudData(uid);
  return res.hasSettings || res.totalTrxCount > 0;
};

// Helper: resolve canonical UID for an email across devices (always prefers real non-demo mosque data)
export const resolveCanonicalUidForEmail = async (
  cleanEmail: string,
  candidateUid?: string
): Promise<{ uid: string; accData: any | null }> => {
  const defaultUid = generateDeterministicUid(cleanEmail);
  const accRef = doc(db, 'dkm_accounts', cleanEmail);
  let accData: any | null = null;
  try {
    const accSnap = await getDoc(accRef);
    accData = accSnap.exists() ? accSnap.data() : null;
  } catch {
    accData = null;
  }

  const candidateSet = new Set<string>();
  if (accData?.uid) candidateSet.add(accData.uid);
  if (accData?.googleUid) candidateSet.add(accData.googleUid);
  if (candidateUid) candidateSet.add(candidateUid);
  candidateSet.add(defaultUid);

  const candidates = Array.from(candidateSet).filter(Boolean);
  const scores = await Promise.all(candidates.map((u) => scoreUidCloudData(u)));
  scores.sort((a, b) => b.score - a.score);

  const best = scores[0];
  let chosenUid = accData?.uid || candidateUid || defaultUid;

  if (best && best.score > 0) {
    // Only switch away from accData.uid if accData.uid is missing or contains only demo/empty data
    const storedScore = scores.find((s) => s.uid === accData?.uid);
    const storedHasRealData = Boolean(
      storedScore &&
        (storedScore.hasCustomProfile ||
          storedScore.nonDemoTrxCount > 0 ||
          storedScore.nonDemoTenantCount > 0 ||
          storedScore.nonDemoBusinessCount > 0)
    );
    if (!accData?.uid || !storedScore || (!storedHasRealData && best.score > storedScore.score)) {
      chosenUid = best.uid;
      // Heal dkm_accounts if it was pointing to an empty/demo UID while real data sits on another UID
      if (
        !isFirestoreQuotaExhausted() &&
        accData &&
        accData.uid !== chosenUid &&
        (best.hasCustomProfile || best.nonDemoTrxCount > 0 || best.nonDemoTenantCount > 0 || best.nonDemoBusinessCount > 0)
      ) {
        try {
          await setDoc(
            accRef,
            { uid: chosenUid, recoveredUidAt: new Date().toISOString() },
            { merge: true }
          );
        } catch (err) {
          if (isQuotaError(err)) markFirestoreQuotaExceeded();
        }
      }
    } else {
      chosenUid = accData.uid;
    }
  }

  return { uid: chosenUid, accData };
};

export interface RecoverableMosqueAccount {
  uid: string;
  namaMasjid: string;
  alamat: string;
  email?: string;
  totalTrxCount: number;
  nonDemoTrxCount: number;
  tenantCount: number;
  isDemoOnly: boolean;
  score: number;
}

// Scan all reachable Firestore paths & accounts to find any missing mosque data (e.g. Masjid Al-Ma'mur)
export const scanRecoverableMosqueAccounts = async (): Promise<RecoverableMosqueAccount[]> => {
  const uidToEmail = new Map<string, string>();
  const candidateUids = new Set<string>();

  if (auth.currentUser?.uid) {
    candidateUids.add(auth.currentUser.uid);
    if (auth.currentUser.email) {
      uidToEmail.set(auth.currentUser.uid, auth.currentUser.email.toLowerCase());
    }
  }

  const storedCurrent = getStoredCurrentLocalUser();
  if (storedCurrent?.uid) {
    candidateUids.add(storedCurrent.uid);
    if (storedCurrent.email) {
      uidToEmail.set(storedCurrent.uid, storedCurrent.email.toLowerCase());
    }
  }

  getStoredLocalUsers().forEach((u) => {
    if (u.uid) {
      candidateUids.add(u.uid);
      if (u.email && !uidToEmail.has(u.uid)) {
        uidToEmail.set(u.uid, u.email.toLowerCase());
      }
    }
    if (u.email) {
      const dUid = generateDeterministicUid(u.email);
      candidateUids.add(dUid);
      if (!uidToEmail.has(dUid)) uidToEmail.set(dUid, u.email.toLowerCase());
    }
  });

  const publicId = getExistingMosquePublicId();
  if (publicId) {
    candidateUids.add(publicId);
  }
  candidateUids.add('dkm_masjid_utama');

  // 1. Scan all registered accounts in dkm_accounts (bounded)
  try {
    const accSnap = await getDocs(query(collection(db, 'dkm_accounts'), limit(50)));
    accSnap.forEach((docSnap) => {
      const data = docSnap.data();
      const email = (data.email || docSnap.id || '').toLowerCase();
      if (data.uid) {
        candidateUids.add(data.uid);
        if (email && !uidToEmail.has(data.uid)) uidToEmail.set(data.uid, email);
      }
      if (data.googleUid) {
        candidateUids.add(data.googleUid);
        if (email && !uidToEmail.has(data.googleUid)) uidToEmail.set(data.googleUid, email);
      }
      if (email) {
        const dUid = generateDeterministicUid(email);
        candidateUids.add(dUid);
        if (!uidToEmail.has(dUid)) uidToEmail.set(dUid, email);
      }
    });
  } catch (e) {
    if (isQuotaError(e)) markFirestoreQuotaExceeded();
    console.warn('Scan dkm_accounts notice:', e);
  }

  // 2. Scan top-level users collection if docs exist (bounded)
  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(50)));
    usersSnap.forEach((docSnap) => {
      candidateUids.add(docSnap.id);
    });
  } catch (e) {
    if (isQuotaError(e)) markFirestoreQuotaExceeded();
  }

  // 3. Scan collectionGroup('settings') so orphaned/unlinked mosque configs are also found (bounded)
  try {
    const settingsGroupSnap = await getDocs(query(collectionGroup(db, 'settings'), limit(50)));
    settingsGroupSnap.forEach((docSnap) => {
      const parentUserDoc = docSnap.ref.parent.parent;
      if (parentUserDoc?.id) {
        candidateUids.add(parentUserDoc.id);
      }
    });
  } catch (e) {
    if (isQuotaError(e)) markFirestoreQuotaExceeded();
  }

  const allUids = Array.from(candidateUids).filter(Boolean);
  const scored = await Promise.all(allUids.map((u) => scoreUidCloudData(u)));

  const results: RecoverableMosqueAccount[] = scored
    .filter((s) => s.hasSettings || s.totalTrxCount > 0)
    .map((s) => ({
      uid: s.uid,
      namaMasjid: s.namaMasjid || 'Profil Masjid Belum Dinamai',
      alamat: s.alamat || '',
      email: uidToEmail.get(s.uid),
      totalTrxCount: s.totalTrxCount,
      nonDemoTrxCount: s.nonDemoTrxCount,
      tenantCount: s.tenantCount,
      isDemoOnly:
        !s.hasCustomProfile &&
        s.nonDemoTrxCount === 0 &&
        s.nonDemoTenantCount === 0 &&
        s.nonDemoBusinessCount === 0,
      score: s.score,
    }))
    .sort((a, b) => b.score - a.score);

  return results;
};

// Switch active session to a recovered UID and bind the user's email in dkm_accounts to it
export const switchAndLinkAccountUid = async (targetUid: string, emailOverride?: string) => {
  const current = getStoredCurrentLocalUser();
  const cleanEmail = (
    emailOverride ||
    current?.email ||
    auth.currentUser?.email ||
    ''
  )
    .trim()
    .toLowerCase();

  if (cleanEmail) {
    try {
      const accRef = doc(db, 'dkm_accounts', cleanEmail);
      await setDoc(
        accRef,
        {
          uid: targetUid,
          email: cleanEmail,
          updatedAt: new Date().toISOString(),
          recoveredUidAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (e) {
      console.warn('Linking recovered UID to dkm_accounts notice:', e);
    }
  }

  const userObj = {
    uid: targetUid,
    email: cleanEmail || `${targetUid}@cloud.dkm`,
    displayName: cleanEmail ? cleanEmail.split('@')[0] : 'Pengurus DKM',
  };
  setStoredCurrentLocalUser(userObj);
  return userObj;
};

// Delete a mosque account and/or its Cloud Firestore data (settings, transactions, registry, Firebase Auth)
export const deleteCloudMosqueAccount = async (
  targetUid: string,
  options?: {
    email?: string;
    deleteCloudData?: boolean;
    deleteAccountRegistry?: boolean;
    deleteFirebaseAuth?: boolean;
  }
): Promise<{ success: boolean; deletedCurrentSession: boolean; warning?: string; error?: string }> => {
  const deleteCloudData = options?.deleteCloudData !== false;
  const deleteAccountRegistry = options?.deleteAccountRegistry !== false;
  const deleteFirebaseAuth = Boolean(options?.deleteFirebaseAuth);
  const cleanEmail = (options?.email || '').trim().toLowerCase();

  let warning: string | undefined;

  try {
    // 1. Delete Cloud Firestore data under users/{targetUid}
    if (deleteCloudData && targetUid) {
      // 1a. Delete all transactions in batches of 400
      try {
        const trxColl = collection(db, 'users', targetUid, 'transactions');
        const trxSnap = await getDocs(trxColl);
        const docs = trxSnap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const chunk = docs.slice(i, i + 400);
          const batch = writeBatch(db);
          chunk.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `users/${targetUid}/transactions`);
      }

      // 1b. Delete all settings docs
      try {
        const settingsColl = collection(db, 'users', targetUid, 'settings');
        const settingsSnap = await getDocs(settingsColl);
        for (const d of settingsSnap.docs) {
          await deleteDoc(d.ref);
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `users/${targetUid}/settings`);
      }

      // 1c. Delete parent users/{targetUid} doc
      try {
        await deleteDoc(doc(db, 'users', targetUid));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `users/${targetUid}`);
      }
    }

    // 2. Delete dkm_accounts registry entries linked to targetUid / cleanEmail
    if (deleteAccountRegistry) {
      if (cleanEmail && !cleanEmail.endsWith('@cloud.dkm')) {
        try {
          const accRef = doc(db, 'dkm_accounts', cleanEmail);
          const accSnap = await getDoc(accRef);
          if (accSnap.exists()) {
            const accData = accSnap.data();
            if (
              deleteFirebaseAuth ||
              accData.uid === targetUid ||
              accData.googleUid === targetUid
            ) {
              await deleteDoc(accRef);
            }
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.DELETE, `dkm_accounts/${cleanEmail}`);
        }
      }
      if (targetUid) {
        try {
          const allAccSnap = await getDocs(query(collection(db, 'dkm_accounts'), limit(100)));
          for (const d of allAccSnap.docs) {
            const accData = d.data();
            if (accData.uid === targetUid || accData.googleUid === targetUid) {
              await deleteDoc(d.ref);
            }
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.DELETE, 'dkm_accounts');
        }
      }
    }

    // 3. Remove from local cached users list
    try {
      const localUsers = getStoredLocalUsers();
      const filtered = localUsers.filter(
        (u) =>
          u.uid !== targetUid &&
          (!cleanEmail || u.email.toLowerCase() !== cleanEmail)
      );
      localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(filtered));
    } catch {
      // ignore
    }

    // 4. Delete Firebase Auth user if deleting active session
    const currentLocal = getStoredCurrentLocalUser();
    const isDeletingCurrent =
      (currentLocal?.uid && currentLocal.uid === targetUid) ||
      (auth.currentUser?.uid && auth.currentUser.uid === targetUid) ||
      deleteFirebaseAuth;

    if (deleteFirebaseAuth && auth.currentUser) {
      try {
        await deleteUser(auth.currentUser);
      } catch (err: any) {
        if (err?.code === 'auth/requires-recent-login') {
          try {
            const isGoogle = auth.currentUser.providerData?.some(
              (p) => p.providerId === 'google.com'
            );
            if (isGoogle) {
              await reauthenticateWithPopup(auth.currentUser, new GoogleAuthProvider());
              await deleteUser(auth.currentUser);
            } else {
              warning =
                'Data Cloud & registrasi akun berhasil dihapus, namun akun Google/Firebase Auth perlu login ulang terbaru jika ingin dihapus permanen dari autentikasi Google.';
            }
          } catch {
            warning =
              'Data Cloud & registrasi akun berhasil dihapus, namun penghapusan sesi Firebase Auth dibatalkan karena perlu verifikasi ulang.';
          }
        } else {
          console.warn('deleteUser notice:', err);
        }
      }
    }

    // 5. Always clear MOSQUE_CLOUD_ID_KEY if it matches the deleted targetUid
    try {
      if (localStorage.getItem(MOSQUE_CLOUD_ID_KEY) === targetUid) {
        localStorage.removeItem(MOSQUE_CLOUD_ID_KEY);
      }
    } catch {
      // ignore
    }

    // 6. Clear active session if current account was deleted
    if (isDeletingCurrent) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
      setStoredCurrentLocalUser(null);
    }

    return {
      success: true,
      deletedCurrentSession: Boolean(isDeletingCurrent),
      warning,
    };
  } catch (err: any) {
    return {
      success: false,
      deletedCurrentSession: false,
      error: err?.message || 'Gagal menghapus akun dan data Cloud.',
    };
  }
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
        const lastLoginMs = accData.lastLoginAt ? Date.parse(accData.lastLoginAt) : 0;
        const needsSync =
          accData.uid !== resolvedUid ||
          !Number.isFinite(lastLoginMs) ||
          Date.now() - lastLoginMs > 12 * 60 * 60 * 1000;
        if (needsSync && !isFirestoreQuotaExhausted()) {
          try {
            await setDoc(
              accRef,
              { uid: resolvedUid, lastLoginAt: new Date().toISOString() },
              { merge: true }
            );
          } catch (syncErr) {
            if (isQuotaError(syncErr)) markFirestoreQuotaExceeded();
          }
        }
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
    if (isQuotaError(firestoreErr)) {
      markFirestoreQuotaExceeded();
    }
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

        const lastLoginMs = resolved.accData?.lastLoginAt
          ? Date.parse(resolved.accData.lastLoginAt)
          : 0;
        const needsWrite =
          !resolved.accData ||
          resolved.accData.uid !== canonicalUid ||
          resolved.accData.googleUid !== userCredential.user.uid ||
          !Number.isFinite(lastLoginMs) ||
          Date.now() - lastLoginMs > 12 * 60 * 60 * 1000;

        if (needsWrite && !isFirestoreQuotaExhausted()) {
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
        }
      } catch (e) {
        if (isQuotaError(e)) markFirestoreQuotaExceeded();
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

export const subscribeAuth = (callback: (user: any | null, ready?: boolean) => void) => {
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
      callback(userObj, true);
    } catch {
      // ignore offline error
    }
  };

  const unsubscribeFb = onAuthStateChanged(auth, async (fbUser) => {
    const storedUser = getStoredCurrentLocalUser();
    if (fbUser && fbUser.email) {
      const cleanEmail = fbUser.email.toLowerCase();
      // If a different email was explicitly signed in via dkm_accounts, keep the explicit session
      if (storedUser && storedUser.email && storedUser.email.toLowerCase() !== cleanEmail) {
        callback(storedUser, true);
        return;
      }
      if (storedUser && storedUser.email?.toLowerCase() === cleanEmail && storedUser.uid) {
        callback(storedUser, true);
        syncCanonicalUser(cleanEmail, storedUser.uid, fbUser.displayName);
      } else {
        // Resolve canonical UID BEFORE first callback so a new device never subscribes/seeds onto a wrong UID
        let resolvedUid = fbUser.uid;
        try {
          const res = await resolveCanonicalUidForEmail(cleanEmail, fbUser.uid);
          resolvedUid = res.uid;
        } catch {
          resolvedUid = fbUser.uid;
        }
        const userObj = {
          uid: resolvedUid,
          email: cleanEmail,
          displayName: fbUser.displayName || cleanEmail.split('@')[0],
        };
        localStorage.setItem(CURRENT_LOCAL_USER_KEY, JSON.stringify(userObj));
        callback(userObj, true);
      }
    } else {
      callback(storedUser, true);
      if (storedUser?.email) {
        syncCanonicalUser(storedUser.email, storedUser.uid, storedUser.displayName);
      }
    }
  });

  const handleCustomAuthEvent = () => {
    const storedUser = getStoredCurrentLocalUser();
    callback(storedUser, true);
  };

  window.addEventListener('dkm_auth_state_changed', handleCustomAuthEvent);

  return () => {
    unsubscribeFb();
    window.removeEventListener('dkm_auth_state_changed', handleCustomAuthEvent);
  };
};

// Persistent Mosque Public Cloud ID for Barcode Sharing
const MOSQUE_CLOUD_ID_KEY = 'dkm_mosque_cloud_public_id_v1';

export const getExistingMosquePublicId = (): string | null => {
  try {
    return localStorage.getItem(MOSQUE_CLOUD_ID_KEY);
  } catch {
    return null;
  }
};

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
  fromCache?: boolean;
  hasPendingWrites?: boolean;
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

  const trxSnap = await getDocs(query(collection(db, 'users', userId, 'transactions'), limit(500)));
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
      const { fromCache, hasPendingWrites } = docSnap.metadata;
      if (docSnap.exists()) {
        const data = docSnap.data();
        onDataUpdate({
          source: 'settings',
          settingsExists: true,
          fromCache,
          hasPendingWrites,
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
          fromCache,
          hasPendingWrites,
        });
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `users/${userId}/settings/config`);
    }
  );

  // Listen to Transactions Collection (bounded)
  const transactionsColl = query(collection(db, 'users', userId, 'transactions'), limit(500));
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
        fromCache: querySnap.metadata.fromCache,
        hasPendingWrites: querySnap.metadata.hasPendingWrites,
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
  if (isQuotaError(error)) {
    markFirestoreQuotaExceeded();
  }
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

const formatWriteError = (e: unknown): { ok: false; error: string; isQuotaExceeded?: boolean } => {
  if (isQuotaError(e)) {
    markFirestoreQuotaExceeded();
    return {
      ok: false,
      isQuotaExceeded: true,
      error: 'Kuota tulis harian Cloud Firestore habis (reset tengah malam waktu Pasifik). Data tetap aman tersimpan di perangkat.',
    };
  }
  return {
    ok: false,
    error: e instanceof Error ? e.message : String(e),
  };
};

// Recursively strip undefined properties because Firestore rejects `undefined` field values
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, any> = {};
    Object.entries(value as Record<string, any>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    });
    return out as T;
  }
  return value;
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
): Promise<{ ok: boolean; error?: string; isQuotaExceeded?: boolean }> => {
  if (!userId) return { ok: false, error: 'Missing userId' };
  const cleanFields = stripUndefined(settings);
  if (Object.keys(cleanFields).length === 0) return { ok: true };
  if (isFirestoreQuotaExhausted()) {
    return {
      ok: false,
      isQuotaExceeded: true,
      error: 'Kuota tulis harian Cloud Firestore sedang penuh. Data tetap tersimpan di perangkat.',
    };
  }
  const path = `users/${userId}/settings/config`;
  try {
    const settingsRef = doc(db, 'users', userId, 'settings', 'config');
    await setDoc(settingsRef, { ...cleanFields, updatedAt: new Date().toISOString() }, { merge: true });
    return { ok: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return formatWriteError(e);
  }
};

// Save individual transaction to Firestore
export const saveTransactionToFirestore = async (
  userId: string,
  trx: Transaction
): Promise<{ ok: boolean; error?: string; isQuotaExceeded?: boolean }> => {
  if (!userId) return { ok: false, error: 'Missing userId' };
  if (isFirestoreQuotaExhausted()) {
    return {
      ok: false,
      isQuotaExceeded: true,
      error: 'Kuota tulis harian Cloud Firestore sedang penuh. Data tetap tersimpan di perangkat.',
    };
  }
  const path = `users/${userId}/transactions/${trx.id}`;
  try {
    const docRef = doc(db, 'users', userId, 'transactions', trx.id);
    const cleanTrx = stripUndefined(trx);
    await setDoc(docRef, cleanTrx);
    return { ok: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return formatWriteError(e);
  }
};

export const deleteTransactionFromFirestore = async (
  userId: string,
  trxId: string
): Promise<{ ok: boolean; error?: string; isQuotaExceeded?: boolean }> => {
  if (!userId) return { ok: false, error: 'Missing userId' };
  if (isFirestoreQuotaExhausted()) {
    return {
      ok: false,
      isQuotaExceeded: true,
      error: 'Kuota tulis harian Cloud Firestore sedang penuh. Perubahan tersimpan di perangkat.',
    };
  }
  const path = `users/${userId}/transactions/${trxId}`;
  try {
    const docRef = doc(db, 'users', userId, 'transactions', trxId);
    await deleteDoc(docRef);
    return { ok: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return formatWriteError(e);
  }
};

// Batch upload all transactions to Firestore (for Initial Sync or Import Backup)
export const bulkSaveTransactionsToFirestore = async (
  userId: string,
  transactions: Transaction[]
): Promise<{ ok: boolean; error?: string; isQuotaExceeded?: boolean }> => {
  if (!userId) return { ok: false, error: 'Missing userId' };
  if (transactions.length === 0) return { ok: true };
  if (isFirestoreQuotaExhausted()) {
    return {
      ok: false,
      isQuotaExceeded: true,
      error: 'Kuota tulis harian Cloud Firestore sedang penuh. Data tetap tersimpan di perangkat.',
    };
  }
  const path = `users/${userId}/transactions`;
  try {
    // Write in chunks of 400 (Firestore batch limit is 500)
    const chunkSize = 400;
    for (let i = 0; i < transactions.length; i += chunkSize) {
      const chunk = transactions.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach((trx) => {
        const docRef = doc(db, 'users', userId, 'transactions', trx.id);
        batch.set(docRef, stripUndefined(trx));
      });
      await batch.commit();
    }
    return { ok: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return formatWriteError(e);
  }
};
