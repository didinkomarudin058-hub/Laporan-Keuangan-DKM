import React from 'react';
import {
  Building2,
  ListFilter,
  FileText,
  Settings,
} from 'lucide-react';
import { AppTab } from '../types';

interface MobileBottomNavProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onOpenAddModal?: () => void;
  onOpenSettingsModal?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  setActiveTab,
}) => {
  return (
    <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-md rounded-2xl bg-emerald-950/55 backdrop-blur-xl border border-white/25 text-white/90 px-1.5 py-1.5 shadow-[0_10px_30px_rgba(6,78,59,0.28)] flex justify-around items-center print:hidden select-none">
      {/* 1. Ikhtisar */}
      <button
        id="mobile-nav-dashboard"
        onClick={() => setActiveTab('dashboard')}
        className={`flex flex-col items-center justify-center py-1.5 px-2.5 rounded-xl transition text-[9.5px] cursor-pointer ${
          activeTab === 'dashboard'
            ? 'text-amber-300 bg-white/20 border border-white/20 font-bold shadow-xs'
            : 'text-white/85 hover:text-white hover:bg-white/10 font-medium'
        }`}
      >
        <Building2 className={`w-4.5 h-4.5 mb-0.5 ${activeTab === 'dashboard' ? 'text-amber-300' : 'text-white/85'}`} />
        <span>Ikhtisar</span>
      </button>

      {/* 2. Jurnal Transaksi */}
      <button
        id="mobile-nav-transactions"
        onClick={() => setActiveTab('transactions')}
        className={`flex flex-col items-center justify-center py-1.5 px-2.5 rounded-xl transition text-[9.5px] cursor-pointer ${
          activeTab === 'transactions'
            ? 'text-amber-300 bg-white/20 border border-white/20 font-bold shadow-xs'
            : 'text-white/85 hover:text-white hover:bg-white/10 font-medium'
        }`}
      >
        <ListFilter className={`w-4.5 h-4.5 mb-0.5 ${activeTab === 'transactions' ? 'text-amber-300' : 'text-white/85'}`} />
        <span>Jurnal</span>
      </button>

      {/* 3. Laporan Bulanan */}
      <button
        id="mobile-nav-monthly-report"
        onClick={() => setActiveTab('monthlyReport')}
        className={`flex flex-col items-center justify-center py-1.5 px-2.5 rounded-xl transition text-[9.5px] cursor-pointer ${
          activeTab === 'monthlyReport'
            ? 'text-amber-300 bg-white/20 border border-white/20 font-bold shadow-xs'
            : 'text-white/85 hover:text-white hover:bg-white/10 font-medium'
        }`}
      >
        <FileText className={`w-4.5 h-4.5 mb-0.5 ${activeTab === 'monthlyReport' ? 'text-amber-300' : 'text-white/85'}`} />
        <span>Laporan</span>
      </button>

      {/* 4. Usaha DKM / Sewa Tanah */}
      <button
        id="mobile-nav-business"
        onClick={() => setActiveTab('business')}
        className={`flex flex-col items-center justify-center py-1.5 px-2.5 rounded-xl transition text-[9.5px] cursor-pointer ${
          activeTab === 'business'
            ? 'text-amber-300 bg-white/20 border border-white/20 font-bold shadow-xs'
            : 'text-white/85 hover:text-white hover:bg-white/10 font-medium'
        }`}
      >
        <Building2 className={`w-4.5 h-4.5 mb-0.5 ${activeTab === 'business' ? 'text-amber-300' : 'text-white/85'}`} />
        <span>Sewa</span>
      </button>

      {/* 5. Menu Pengaturan */}
      <button
        id="mobile-nav-settings"
        onClick={() => setActiveTab('settings')}
        className={`flex flex-col items-center justify-center py-1.5 px-2.5 rounded-xl transition text-[9.5px] cursor-pointer ${
          activeTab === 'settings'
            ? 'text-amber-300 bg-white/20 border border-white/20 font-bold shadow-xs'
            : 'text-white/85 hover:text-white hover:bg-white/10 font-medium'
        }`}
        title="Menu Pengaturan DKM & Opsi"
      >
        <Settings className={`w-4.5 h-4.5 mb-0.5 ${activeTab === 'settings' ? 'text-amber-300' : 'text-white/85'}`} />
        <span>Pengaturan</span>
      </button>
    </div>
  );
};

