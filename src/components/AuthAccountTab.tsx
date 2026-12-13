import React, { useState, useEffect } from 'react';
import {
  User as UserIcon,
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  UserPlus,
  KeyRound,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Loader2,
  CloudCheck,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Laptop,
  Search,
  Database,
  Trash2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
  logoutUser,
  sendPasswordReset,
  resetOrUpdateAccountPassword,
  scanRecoverableMosqueAccounts,
  switchAndLinkAccountUid,
  deleteCloudMosqueAccount,
  RecoverableMosqueAccount,
} from '../lib/firebase';

interface AuthAccountTabProps {
  currentUser: User | any | null;
  isSyncing?: boolean;
  onAccountDeleted?: () => void;
}

export const AuthAccountTab: React.FC<AuthAccountTabProps> = ({
  currentUser,
  isSyncing = false,
  onAccountDeleted,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [isSyncChecking, setIsSyncChecking] = useState(false);
  const [isScanningCloud, setIsScanningCloud] = useState(false);
  const [recoveredAccounts, setRecoveredAccounts] = useState<RecoverableMosqueAccount[] | null>(null);

  // Delete active account states
  const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [alsoDeleteCloudData, setAlsoDeleteCloudData] = useState(true);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Delete specific cloud account item states
  const [confirmDeleteCloudTarget, setConfirmDeleteCloudTarget] =
    useState<RecoverableMosqueAccount | null>(null);
  const [isDeletingCloudItem, setIsDeletingCloudItem] = useState(false);

  const handleScanCloudAccounts = async () => {
    setIsScanningCloud(true);
    setErrorMsg(null);
    try {
      const found = await scanRecoverableMosqueAccounts();
      setRecoveredAccounts(found);
    } catch (err: any) {
      setErrorMsg('Gagal memindai data Cloud: ' + (err?.message || err));
    } finally {
      setIsScanningCloud(false);
    }
  };

  useEffect(() => {
    handleScanCloudAccounts();
  }, [currentUser?.uid]);

  const handleRestoreAccount = async (acc: RecoverableMosqueAccount) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);
    try {
      await switchAndLinkAccountUid(acc.uid, currentUser?.email || acc.email);
      setSuccessMsg(
        `Data "${acc.namaMasjid}" (${acc.totalTrxCount} transaksi) berhasil dipulihkan dan dihubungkan ke akun ini!`
      );
      await handleScanCloudAccounts();
    } catch (err: any) {
      setErrorMsg('Gagal memulihkan data: ' + (err?.message || err));
    } finally {
      setIsLoading(false);
    }
  };

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setNewResetPassword('');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSwitchMode = (newMode: 'login' | 'register' | 'forgot') => {
    setMode(newMode);
    resetForm();
  };

  const handleVerifyCloudSync = async () => {
    if (!currentUser?.uid) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSyncChecking(true);
    try {
      const { fetchCloudDataOnce } = await import('../lib/firebase');
      const payloads = await fetchCloudDataOnce(currentUser.uid);
      const settingsPayload = payloads.find((p) => p.source === 'settings');
      const trxPayload = payloads.find((p) => p.source === 'transactions');
      const trxCount = trxPayload?.transactions?.length ?? 0;
      const masjidName = settingsPayload?.mosqueProfile?.namaMasjid;
      setSuccessMsg(
        `Sinkronisasi Cloud terhubung!${masjidName ? ` Masjid: ${masjidName} •` : ''} ${trxCount} transaksi tersimpan aman di Cloud.`
      );
    } catch (err: any) {
      setErrorMsg('Gagal memeriksa sinkronisasi Cloud: ' + (err?.message || err));
    } finally {
      setIsSyncChecking(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);
    const res = await loginWithGoogle();
    setIsLoading(false);

    if (res.error) {
      setErrorMsg(res.error);
    } else {
      setSuccessMsg('Berhasil masuk dengan akun Google! Data kas tersinkron otomatis.');
      resetForm();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim()) {
      setErrorMsg('Alamat email harus diisi.');
      return;
    }

    if (mode === 'forgot') {
      if (newResetPassword) {
        if (newResetPassword.length < 6) {
          setErrorMsg('Password baru minimal 6 karakter.');
          return;
        }
        setIsLoading(true);
        const res = await resetOrUpdateAccountPassword(email.trim(), newResetPassword);
        setIsLoading(false);
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setSuccessMsg(
            `Password baru untuk ${email.trim()} berhasil disimpan dan akun langsung terhubung di laptop ini!`
          );
          resetForm();
        }
        return;
      }

      setIsLoading(true);
      const res = await sendPasswordReset(email.trim());
      setIsLoading(false);
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(
          `Link instruksi reset password telah dikirim ke email ${email}. Silakan periksa kotak masuk/spam email Anda.`
        );
      }
      return;
    }

    if (!password) {
      setErrorMsg('Password harus diisi.');
      return;
    }

    if (mode === 'register') {
      if (password.length < 6) {
        setErrorMsg('Password minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi password tidak cocok. Silakan samakan kedua kolom password.');
        return;
      }

      setIsLoading(true);
      const res = await registerWithEmail(email.trim(), password);
      setIsLoading(false);

      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(
          `Akun DKM Pengurus (${email.trim()}) berhasil didaftarkan & disinkronkan ke cloud! Anda telah otomatis masuk.`
        );
        resetForm();
      }
    } else if (mode === 'login') {
      setIsLoading(true);
      const res = await loginWithEmail(email.trim(), password);
      setIsLoading(false);

      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(`Berhasil masuk sebagai ${email.trim()}! Data kas DKM tersinkron secara multi-perangkat.`);
        resetForm();
      }
    }
  };

  const handleLogout = async () => {
    setIsLoading(true);
    const res = await logoutUser();
    setIsLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
    } else {
      setSuccessMsg('Anda telah keluar dari akun.');
    }
  };

  const handleQuickPasswordReset = async () => {
    if (!currentUser?.email) return;
    setIsLoading(true);
    const res = await sendPasswordReset(currentUser.email);
    setIsLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
    } else {
      setSuccessMsg(`Link reset password telah dikirim ke ${currentUser.email}`);
    }
  };

  const handleDeleteActiveAccount = async () => {
    if (!currentUser?.uid) return;
    if (deleteConfirmText.trim().toUpperCase() !== 'HAPUS') {
      setErrorMsg('Ketik kata HAPUS pada kolom konfirmasi untuk menghapus akun.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setIsDeletingAccount(true);

    const deletedEmail = currentUser.email || '';
    const res = await deleteCloudMosqueAccount(currentUser.uid, {
      email: deletedEmail,
      deleteCloudData: alsoDeleteCloudData,
      deleteAccountRegistry: true,
      deleteFirebaseAuth: true,
    });

    setIsDeletingAccount(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Gagal menghapus akun.');
      return;
    }

    setConfirmDeleteActive(false);
    setDeleteConfirmText('');
    onAccountDeleted?.();
    await handleScanCloudAccounts();

    setSuccessMsg(
      res.warning ||
        `Akun ${deletedEmail || currentUser.uid}${
          alsoDeleteCloudData ? ' beserta seluruh data Cloud-nya' : ''
        } berhasil dihapus permanen.`
    );
  };

  const handleDeleteCloudEntry = async (acc: RecoverableMosqueAccount) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsDeletingCloudItem(true);

    const isActive = currentUser?.uid === acc.uid;
    const res = await deleteCloudMosqueAccount(acc.uid, {
      email: acc.email,
      deleteCloudData: true,
      deleteAccountRegistry: true,
      deleteFirebaseAuth: isActive,
    });

    setIsDeletingCloudItem(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Gagal menghapus data Cloud.');
      return;
    }

    setConfirmDeleteCloudTarget(null);
    if (res.deletedCurrentSession) {
      onAccountDeleted?.();
    }
    await handleScanCloudAccounts();

    setSuccessMsg(
      res.warning ||
        `Data "${acc.namaMasjid}" (${acc.totalTrxCount} transaksi) berhasil dihapus dari Cloud.`
    );
  };

  return (
    <div className="space-y-5">
      {/* Messages */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3.5 rounded-xl text-xs flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{errorMsg}</span>
          </div>
          {email && mode === 'login' && (
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setErrorMsg(null);
                }}
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] rounded-lg transition cursor-pointer flex items-center gap-1 shadow-xs"
              >
                <KeyRound className="w-3 h-3" />
                <span>Atur Ulang Password: {email.trim()}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-xl text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-semibold">{successMsg}</span>
        </div>
      )}

      {/* Logged In View */}
      {currentUser ? (
        <div className="bg-slate-900 text-white p-5 rounded-2xl space-y-4 border border-slate-800 shadow-md">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-emerald-800 text-amber-300 rounded-full flex items-center justify-center font-bold">
                <UserIcon className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                  Akun DKM Terhubung
                </span>
                <span className="text-sm font-bold text-white font-mono">
                  {currentUser.email}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1">
                <CloudCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Sync Aktif</span>
              </span>
            </div>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80 text-xs text-slate-300 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Sinkronisasi Multi-Perangkat Aktif (HP & Laptop)</span>
              </div>
              <button
                type="button"
                onClick={handleVerifyCloudSync}
                disabled={isSyncChecking}
                className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold rounded-lg transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncChecking ? 'animate-spin' : ''}`} />
                <span>{isSyncChecking ? 'Memeriksa...' : 'Cek Sinkronisasi'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Seluruh data buku kas, profil masjid, rekap usaha, dan data sewa tersimpan aman di cloud Firebase. Gunakan akun <strong className="text-slate-200">{currentUser.email}</strong> (via Google atau Email &amp; Password yang sama) di HP, Laptop, atau Tablet lain untuk membuka data yang sama.
            </p>
            <div className="text-[10px] text-slate-400 font-mono bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-700/60 truncate">
              ID Sinkronisasi: {currentUser.uid}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={handleQuickPasswordReset}
              disabled={isLoading || isDeletingAccount}
              className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 font-semibold transition cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Kirim Link Reset via Email</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteActive((v) => !v);
                  setDeleteConfirmText('');
                  setErrorMsg(null);
                }}
                disabled={isLoading || isDeletingAccount}
                className="bg-slate-800 hover:bg-rose-950/80 text-rose-400 hover:text-rose-300 border border-rose-500/40 font-bold text-xs py-2 px-3 rounded-lg transition flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Akun</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoading || isDeletingAccount}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs py-2 px-3.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </div>

          {confirmDeleteActive && (
            <div className="bg-rose-950/60 border border-rose-500/50 rounded-xl p-4 space-y-3 mt-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h5 className="text-xs font-extrabold text-rose-200">
                      Hapus Akun Secara Permanen?
                    </h5>
                    <p className="text-[11px] text-rose-200/80 leading-relaxed">
                      Tindakan ini akan menghapus akun <strong>{currentUser.email}</strong> dari sistem login Cloud dan tidak dapat dibatalkan.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteActive(false);
                    setDeleteConfirmText('');
                  }}
                  className="text-rose-300 hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-rose-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={alsoDeleteCloudData}
                  onChange={(e) => setAlsoDeleteCloudData(e.target.checked)}
                  className="rounded border-rose-400 text-rose-600 focus:ring-rose-500"
                />
                <span>Hapus juga seluruh data kas masjid, transaksi, usaha &amp; sewa di Cloud</span>
              </label>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-rose-200">
                  Ketik <span className="font-mono bg-rose-900 px-1.5 py-0.5 rounded">HAPUS</span> untuk konfirmasi:
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="Ketik HAPUS..."
                  className="w-full px-3 py-2 text-xs bg-slate-950/70 border border-rose-500/50 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteActive(false);
                    setDeleteConfirmText('');
                  }}
                  disabled={isDeletingAccount}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-lg transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleDeleteActiveAccount}
                  disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'HAPUS'}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-bold text-xs rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                >
                  {isDeletingAccount ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isDeletingAccount ? 'Menghapus...' : 'Ya, Hapus Akun Permanen'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Not Logged In - Login / Register / Forgot Form */
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
          {/* Multi-Device Login Helper Banner */}
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200 p-4 rounded-xl space-y-2">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-xs">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                  <span>Sinkronisasi Multi-Perangkat (HP &amp; Laptop)</span>
                  <span className="bg-emerald-600 text-white text-[9px] px-1.5 py-0.5 rounded font-bold">Cloud Sync</span>
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">
                  Masuk menggunakan <strong>Akun Google</strong> atau <strong>Email &amp; Password</strong> yang sama di HP dan Laptop agar seluruh data kas dan sewa langsung terhubung otomatis.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-emerald-800 font-semibold pt-1 border-t border-emerald-100">
              <span className="flex items-center gap-1"><Smartphone className="w-3.5 h-3.5" /> HP / Android</span>
              <span className="flex items-center gap-1"><Laptop className="w-3.5 h-3.5" /> Laptop / PC</span>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => handleSwitchMode('login')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 ${
                mode === 'login'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Masuk Akun</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('register')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 ${
                mode === 'register'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Buat Akun Baru</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('forgot')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 ${
                mode === 'forgot'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Lupa / Reset Password</span>
            </button>
          </div>

          <p className="text-xs text-slate-500 italic">
            {mode === 'login' &&
              'Masuk dengan akun DKM untuk mengaktifkan sinkronisasi cloud real-time antar perangkat (HP & Laptop).'}
            {mode === 'register' &&
              'Daftarkan akun DKM baru untuk dapat mengakses data kas dari mana saja secara otomatis.'}
            {mode === 'forgot' &&
              'Atur ulang password akun DKM Anda secara langsung atau kirim instruksi ke email.'}
          </p>

          {/* Quick Google Sign-In Option */}
          {mode !== 'forgot' && (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={isLoading}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 shadow-xs transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>
                  {mode === 'register'
                    ? 'Daftar Instan dengan Akun Google'
                    : 'Masuk Instan dengan Akun Google'}
                </span>
              </button>

              <div className="relative my-3 flex items-center justify-center">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-2 text-[10px] uppercase tracking-wider font-extrabold text-slate-400 absolute">
                  atau via email
                </span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {/* Email Field */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Alamat Email DKM
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  placeholder="masjid.dkm@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Password Field (for Login / Register) */}
            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Minimal 6 karakter..."
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-10 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                  {/* Perlihatkan Password Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    title={showPassword ? 'Sembunyikan Password' : 'Perlihatkan Password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Confirm Password Field (for Register) */}
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ulangi Password (Konfirmasi)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    placeholder="Ulangi password..."
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-9 pr-10 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                  {/* Perlihatkan Password Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    title={showConfirmPassword ? 'Sembunyikan Password' : 'Perlihatkan Password'}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Direct New Password (for Forgot / Reset Mode) */}
            {mode === 'forgot' && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Setel Password Baru Langsung (Opsional)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Masukkan password baru jika ingin langsung mengganti..."
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      className="w-full pl-9 pr-10 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4 text-amber-700" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Isi kolom ini jika Anda ingin langsung mengganti password dan login tanpa perlu membuka inbox email.
                  </span>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className={`w-full py-2.5 px-4 font-bold text-xs rounded-lg shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-50 text-white ${
                  mode === 'forgot'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : mode === 'login' ? (
                  <LogIn className="w-4 h-4" />
                ) : mode === 'register' ? (
                  <UserPlus className="w-4 h-4" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>
                  {isLoading
                    ? 'Memproses...'
                    : mode === 'login'
                    ? 'Masuk Ke Akun DKM'
                    : mode === 'register'
                    ? 'Daftar Akun Baru'
                    : newResetPassword
                    ? 'Simpan Password Baru & Masuk'
                    : 'Kirim Link Reset via Email'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cloud Data Recovery Scanner */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900">
                Pemulihan Data Masjid di Cloud
              </h4>
              <p className="text-[11px] text-slate-600">
                Jika nama masjid atau transaksi sebelumnya tidak tampil setelah pindah perangkat, pindai &amp; pulihkan data masjid Anda di bawah ini.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleScanCloudAccounts}
            disabled={isScanningCloud}
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg transition flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 self-end sm:self-auto"
          >
            {isScanningCloud ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>{isScanningCloud ? 'Memindai Cloud...' : 'Cari Data Masjid'}</span>
          </button>
        </div>

        {recoveredAccounts && recoveredAccounts.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-amber-200/80">
            {recoveredAccounts.map((acc) => {
              const isActive = currentUser?.uid === acc.uid;
              const isConfirmingDelete = confirmDeleteCloudTarget?.uid === acc.uid;
              return (
                <div
                  key={acc.uid}
                  className={`p-3 rounded-xl border space-y-2.5 ${
                    isActive
                      ? 'bg-emerald-50 border-emerald-300'
                      : !acc.isDemoOnly
                      ? 'bg-white border-amber-300 shadow-xs'
                      : 'bg-white/70 border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900">
                          {acc.namaMasjid}
                        </span>
                        {!acc.isDemoOnly && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Data Asli
                          </span>
                        )}
                        {isActive && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">
                            Aktif Saat Ini
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {acc.totalTrxCount} transaksi ({acc.nonDemoTrxCount} transaksi asli) • {acc.tenantCount} data sewa
                        {acc.email ? ` • Akun: ${acc.email}` : ''}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400 truncate">
                        UID: {acc.uid}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => handleRestoreAccount(acc)}
                          disabled={isLoading || isDeletingCloudItem}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-lg transition shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Pulihkan Data Ini
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteCloudTarget(isConfirmingDelete ? null : acc)
                        }
                        disabled={isLoading || isDeletingCloudItem}
                        className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs rounded-lg transition flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                        title="Hapus akun & data ini dari Cloud"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-[11px] text-rose-800 font-semibold">
                        Hapus permanen akun &amp; data Cloud <strong>"{acc.namaMasjid}"</strong> ({acc.totalTrxCount} transaksi)?
                      </p>
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCloudTarget(null)}
                          disabled={isDeletingCloudItem}
                          className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-[11px] rounded-lg transition cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCloudEntry(acc)}
                          disabled={isDeletingCloudItem}
                          className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] rounded-lg transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isDeletingCloudItem ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                          <span>{isDeletingCloudItem ? 'Menghapus...' : 'Ya, Hapus Permanen'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {recoveredAccounts && recoveredAccounts.length === 0 && !isScanningCloud && (
          <p className="text-[11px] text-slate-500 italic pt-1">
            Belum ada data masjid lain yang terdeteksi di Cloud. Pastikan Anda masuk dengan email atau akun Google yang sama saat data dibuat.
          </p>
        )}
      </div>
    </div>
  );
};


