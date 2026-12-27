import React from 'react';
import {
  Users,
  Globe,
  ShoppingCart,
  Settings,
  Tag,
  LogOut,
  Layers,
  LayoutDashboard,
  ArrowLeft,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface SidebarItemProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: number;
}

function SidebarItem({ icon, label, active, onClick, badge }: SidebarItemProps) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md transition-colors duration-150 cursor-pointer whitespace-nowrap ${
        active
          ? 'bg-[#1A1715] text-[#F8F6F1]'
          : 'text-[#524C44] hover:bg-[#EFECE5] hover:text-[#1A1715]'
      }`}
    >
      <span className="flex items-center gap-3 min-w-0">
        <span className={`shrink-0 ${active ? 'text-[#F8F6F1]' : 'text-[#524C44]'}`}>
          {icon}
        </span>
        <span className="text-[13px] font-medium truncate">{label}</span>
      </span>
      {badge !== undefined && badge > 0 && (
        <span
          className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm font-semibold tabular-nums shrink-0 ${
            active
              ? 'bg-[#C55221] text-white'
              : 'bg-[#C55221]/10 text-[#C55221]'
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
  pendingPurchasesCount = 0,
  mobileOpen = false,
  onCloseMobile,
}: AdminSidebarProps) {
  const handleSelect = (tab: string) => {
    setActiveTab(tab);
    onCloseMobile?.();
  };

  const sidebarBody = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 border-b border-[#D6D0C4] flex items-center justify-between shrink-0">
        <Link to="/" className="inline-flex items-baseline gap-1.5 select-none whitespace-nowrap">
          <span className="font-display-impeccable text-xl font-bold tracking-tight text-[#1A1715] lowercase">
            invitado
          </span>
          <span className="font-mono text-[10px] font-medium text-[#524C44]">
            Admin
          </span>
        </Link>
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-md transition-colors cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-5 overflow-y-auto space-y-6">
        <div className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-[#524C44]">
            Workspace
          </p>
          <SidebarItem
            icon={<LayoutDashboard className="w-4 h-4" />}
            label="Overview"
            active={activeTab === 'templates'}
            onClick={() => handleSelect('templates')}
          />
          <SidebarItem
            icon={<Globe className="w-4 h-4" />}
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
            icon={<ShoppingCart className="w-4 h-4" />}
            label="Orders"
            active={activeTab === 'purchases'}
            onClick={() => handleSelect('purchases')}
            badge={pendingPurchasesCount}
          />
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-[#524C44]">
            Configuration
          </p>
          <SidebarItem
            icon={<Layers className="w-4 h-4" />}
            label="Plans & Limits"
            active={activeTab === 'plans'}
            onClick={() => handleSelect('plans')}
          />
          <SidebarItem
            icon={<Tag className="w-4 h-4" />}
            label="Pricing & Promos"
            active={activeTab === 'promos'}
            onClick={() => handleSelect('promos')}
          />
          <SidebarItem
            icon={<Settings className="w-4 h-4" />}
            label="System Config"
            active={activeTab === 'settings'}
            onClick={() => handleSelect('settings')}
          />
        </div>
      </nav>

      <div className="p-3 border-t border-[#D6D0C4] space-y-1 shrink-0">
        <Link
          to="/dashboard"
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[13px] font-medium text-[#524C44] hover:bg-[#EFECE5] hover:text-[#1A1715] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to App</span>
        </Link>
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[13px] font-medium text-[#524C44] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] border-r border-[#D6D0C4] bg-[#FFFEFB] h-screen sticky top-0 shrink-0">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[150] lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1A1715]/40 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] border-r border-[#D6D0C4] bg-[#FFFEFB] h-full shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
