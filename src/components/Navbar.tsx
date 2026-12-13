import React from 'react';
import {
  Building2,
  Tv,
  FileText,
  BarChart3,
  ListFilter,
  Settings,
  Globe,
  LogIn,
} from 'lucide-react';
import { MosqueProfile, AppTab } from '../types';

interface NavbarProps {
  mosqueProfile: MosqueProfile;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onOpenSettingsModal?: (tab?: 'profile' | 'account' | 'categories' | 'backup' | 'pwa') => void;
  onOpenPwaModal?: () => void;
  isPublicMode?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  mosqueProfile,
  activeTab,
  setActiveTab,
  isPublicMode = false,
}) => {
  return (
    <>
      <header id="dkm-app-navbar" className="bg-emerald-900 text-white shadow-md border-b border-emerald-800 print:hidden">
        {/* Main Header Banner */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-3">
          {/* Brand & Mosque Name + Address */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/15 flex items-center justify-center text-white shadow-inner border border-white/25 shrink-0 overflow-hidden">
              {mosqueProfile.logoUrl ? (
                <img
                  src={mosqueProfile.logoUrl}
                  alt="Logo Masjid"
                  className="w-full h-full object-contain p-0.5 bg-white rounded-xl"
                />
              ) : (
                <Building2 className="w-6 h-6 text-white" />
              )}
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-bold tracking-tight text-white leading-tight">
                {mosqueProfile.namaMasjid}
              </h1>
              <p className="text-[11px] sm:text-xs text-emerald-200/90 font-normal">
                {[mosqueProfile.alamat, mosqueProfile.desa ? `Desa ${mosqueProfile.desa}` : '', mosqueProfile.kota].filter(Boolean).join(' ')}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Floating Transparent Navigation Bar (Desktop & Tablet) - Only rendered when NOT in Public Mode */}
      {!isPublicMode && (
        <div className="sticky top-3 z-30 hidden md:block px-4 sm:px-6 lg:px-8 mt-3 pointer-events-none print:hidden">
          <nav
            aria-label="Menu Navigasi Utama"
            className="max-w-7xl mx-auto pointer-events-auto bg-emerald-950/55 backdrop-blur-xl border border-white/25 rounded-2xl shadow-[0_10px_30px_rgba(6,78,59,0.22)] px-2 py-1.5 flex overflow-x-auto no-scrollbar gap-1 sm:gap-1.5 items-center"
          >
            <button
              id="nav-tab-dashboard"
              onClick={() => setActiveTab('dashboard')}
              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'text-white/90 font-medium hover:text-amber-200 hover:bg-white/10'
              }`}
            >
              <Building2 className={`w-4 h-4 ${activeTab === 'dashboard' ? 'text-amber-300' : 'text-emerald-200'}`} />
              <span>Ikhtisar Kas Utama</span>
            </button>

            <button
              id="nav-tab-transactions"
              onClick={() => setActiveTab('transactions')}
              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'transactions'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'text-white/90 font-medium hover:text-amber-200 hover:bg-white/10'
              }`}
            >
              <ListFilter className={`w-4 h-4 ${activeTab === 'transactions' ? 'text-amber-300' : 'text-emerald-200'}`} />
              <span>Jurnal Transaksi</span>
            </button>

            <button
              id="nav-tab-business"
              onClick={() => setActiveTab('business')}
              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'business'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'text-white/90 font-medium hover:text-amber-200 hover:bg-white/10'
              }`}
            >
              <Building2 className={`w-4 h-4 ${activeTab === 'business' ? 'text-amber-300' : 'text-emerald-200'}`} />
              <span>Sewa</span>
            </button>

            <button
              id="nav-tab-monthly-report"
              onClick={() => setActiveTab('monthlyReport')}
              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'monthlyReport'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'text-white/90 font-medium hover:text-amber-200 hover:bg-white/10'
              }`}
            >
              <FileText className={`w-4 h-4 ${activeTab === 'monthlyReport' ? 'text-amber-300' : 'text-emerald-200'}`} />
              <span>Laporan Bulanan & AI Narasi</span>
            </button>

            <button
              id="nav-tab-analytics"
              onClick={() => setActiveTab('analytics')}
              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'analytics'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'text-white/90 font-medium hover:text-amber-200 hover:bg-white/10'
              }`}
            >
              <BarChart3 className={`w-4 h-4 ${activeTab === 'analytics' ? 'text-amber-300' : 'text-emerald-200'}`} />
              <span>Grafik & Analisis Kas</span>
            </button>

            <button
              id="nav-tab-tv-mode"
              onClick={() => setActiveTab('tvMode')}
              className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'tvMode'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'bg-white/10 text-amber-300 font-medium hover:bg-white/20 border border-white/15'
              }`}
            >
              <Tv className="w-4 h-4 text-amber-300" />
              <span>Tampilan TV Kas</span>
            </button>

            <button
              id="nav-tab-settings"
              onClick={() => setActiveTab('settings')}
              className={`ml-auto px-3.5 py-1.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-white/20 text-amber-300 font-bold border border-white/25 shadow-xs backdrop-blur-sm'
                  : 'text-white/90 font-medium hover:text-amber-200 hover:bg-white/10'
              }`}
              title="Menu Pengaturan DKM"
              aria-label="Pengaturan"
            >
              <Settings className={`w-4 h-4 ${activeTab === 'settings' ? 'text-amber-300' : 'text-amber-300/90'}`} />
              <span>Pengaturan</span>
            </button>
          </nav>
        </div>
      )}
    </>
  );
};
