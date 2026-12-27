import React from 'react';
import {
  Users,
  Layout,
  ShoppingCart,
  Settings,
  History,
  LogOut,
  ShieldCheck,
  Package,
  Layers
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface SidebarItemProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: string | number;
}

function SidebarItem({ icon, label, active, onClick, badge }: SidebarItemProps) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-sm transition-colors duration-150 group cursor-pointer ${
        active
          ? 'bg-[#C55221] text-white'
          : 'text-[#524C44] hover:bg-[#EFECE5] hover:text-[#1A1715]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className={`shrink-0 transition-colors ${active ? 'text-white' : 'text-[#524C44] group-hover:text-[#1A1715]'}`}>
          {icon}
        </span>
        <span className="text-[13px] font-semibold tracking-tight truncate">{label}</span>
      </div>
      {badge !== undefined && badge !== 0 && (
        <span
          className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm font-bold tabular-nums ${
            active ? 'bg-white/20 text-white' : 'bg-[#EFECE5] text-[#C55221] border border-[#D6D0C4]'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

interface AdminSidebarProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  onLogout: () => void;
  pendingPurchasesCount?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function AdminSidebar({
  activeTab,
  setActiveTab,
  onLogout,
  pendingPurchasesCount,
  mobileOpen = false,
  onCloseMobile
}: AdminSidebarProps) {
  const handleSelect = (tab: string) => {
    setActiveTab(tab);
    onCloseMobile?.();
  };

  const sidebarBody = (
    <>
      <div className="px-6 py-5 border-b border-[#D6D0C4] flex items-center justify-between">
        <Link to="/" className="inline-flex items-center select-none">
          <span className="font-display-impeccable text-2xl font-bold tracking-tight text-[#1A1715] lowercase">
            invitado
          </span>
        </Link>
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-sm transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <span className="font-mono text-xs font-bold">✕</span>
          </button>
        )}
      </div>

      <nav className="flex-1 px-4 py-6 space-y-1">
        <div className="px-3 pb-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44]">
            Management
          </span>
        </div>
        <SidebarItem
          icon={<Package className="w-4 h-4" />}
          label="Admin Dashboard"
          active={activeTab === 'templates'}
          onClick={() => handleSelect('templates')}
        />
        <SidebarItem
          icon={<Layout className="w-4 h-4" />}
          label="Registry Sites"
          active={activeTab === 'sites'}
          onClick={() => handleSelect('sites')}
        />
        <SidebarItem
          icon={<Users className="w-4 h-4" />}
          label="User Accounts"
          active={activeTab === 'users'}
          onClick={() => handleSelect('users')}
        />
        <SidebarItem
          icon={<Layers className="w-4 h-4" />}
          label="Plans & Limits"
          active={activeTab === 'plans'}
          onClick={() => handleSelect('plans')}
        />
        <SidebarItem
          icon={<ShoppingCart className="w-4 h-4" />}
          label="Orders"
          active={activeTab === 'purchases'}
          onClick={() => handleSelect('purchases')}
          badge={pendingPurchasesCount || undefined}
        />

        <div className="px-3 pt-6 pb-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44]">
            System
          </span>
        </div>
        <SidebarItem
          icon={<Settings className="w-4 h-4" />}
          label="System Config"
          active={activeTab === 'settings'}
          onClick={() => handleSelect('settings')}
        />
        <SidebarItem
          icon={<History className="w-4 h-4" />}
          label="Pricing & Promos"
          active={activeTab === 'promos'}
          onClick={() => handleSelect('promos')}
        />
      </nav>

      <div className="p-4 mt-auto border-t border-[#D6D0C4] space-y-3">
        <SidebarItem
          icon={<LogOut className="w-4 h-4" />}
          label="Sign Out"
          active={false}
          onClick={onLogout}
        />
        <div className="flex items-center gap-3 px-3 py-2 border border-[#D6D0C4] bg-[#FFFEFB] rounded-sm">
          <div className="w-8 h-8 rounded-sm bg-[#C55221]/10 flex items-center justify-center text-[#C55221] shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#524C44]">Access Role</span>
            <span className="text-xs font-semibold text-[#1A1715] truncate">SuperAdmin</span>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      <aside className="hidden lg:flex w-68 border-r border-[#D6D0C4] bg-[#F8F6F1] flex-col h-screen sticky top-0 overflow-y-auto shrink-0">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[150] lg:hidden flex">
          <div className="fixed inset-0 bg-[#1A1715]/40 backdrop-blur-xs" onClick={onCloseMobile} />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-[#D6D0C4] bg-[#F8F6F1] flex flex-col h-full overflow-y-auto shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
