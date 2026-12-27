import React from 'react';
import { ArrowUpRight } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  detail: string;
  onClick?: () => void;
  highlight?: boolean;
}

function StatCard({ label, value, detail, onClick, highlight }: StatCardProps) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`text-left w-full bg-[#FFFEFB] border rounded-lg p-5 transition-colors duration-150 flex flex-col justify-between gap-3 ${
        highlight ? 'border-[#C55221]' : 'border-[#D6D0C4]'
      } ${onClick ? 'hover:border-[#1A1715] cursor-pointer group' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#524C44]">{label}</span>
        {onClick && (
          <ArrowUpRight className="w-3.5 h-3.5 text-[#524C44] group-hover:text-[#1A1715] transition-colors shrink-0" />
        )}
      </div>
      <div>
        <div className="font-display-impeccable text-3xl font-bold text-[#1A1715] tracking-tight tabular-nums leading-none">
          {value}
        </div>
        <p className="text-xs text-[#524C44] mt-2 tabular-nums">{detail}</p>
      </div>
    </Tag>
  );
}

interface AdminStatsOverviewProps {
  totalUsers: number;
  freeUsers: number;
  standardUsers: number;
  totalWebsites: number;
  livePublished: number;
  pendingOrders: number;
  approvedRevenue: number;
  onNavigate?: (tab: 'users' | 'sites' | 'purchases') => void;
}

export function AdminStatsOverview({
  totalUsers,
  freeUsers,
  standardUsers,
  totalWebsites,
  livePublished,
  pendingOrders,
  approvedRevenue,
  onNavigate,
}: AdminStatsOverviewProps) {
  const launchRate = totalWebsites > 0 ? Math.round((livePublished / totalWebsites) * 100) : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <StatCard
        label="Total Users"
        value={totalUsers.toLocaleString()}
        detail={`${standardUsers} Standard · ${freeUsers} Free`}
        onClick={onNavigate ? () => onNavigate('users') : undefined}
      />
      <StatCard
        label="Live Sites"
        value={`${livePublished} / ${totalWebsites}`}
        detail={`${launchRate}% published rate`}
        onClick={onNavigate ? () => onNavigate('sites') : undefined}
      />
      <StatCard
        label="Pending Orders"
        value={pendingOrders}
        detail={pendingOrders === 0 ? 'All orders reviewed' : 'Awaiting approval'}
        highlight={pendingOrders > 0}
        onClick={onNavigate ? () => onNavigate('purchases') : undefined}
      />
      <StatCard
        label="Approved Revenue"
        value={`₱${approvedRevenue.toLocaleString()}`}
        detail="From verified orders"
        onClick={onNavigate ? () => onNavigate('purchases') : undefined}
      />
    </div>
  );
}

interface TierAndTemplatePanelProps {
  totalUsers: number;
  freeUsers: number;
  standardUsers: number;
  totalWebsites: number;
  templateStats: { template1: number; custom: number };
}

export function TierAndTemplatePanel({
  totalUsers,
  freeUsers,
  standardUsers,
  totalWebsites,
  templateStats,
}: TierAndTemplatePanelProps) {
  const userDenom = Math.max(1, totalUsers);
  const freePct = Math.round((freeUsers / userDenom) * 100);
  const standardPct = Math.round((standardUsers / userDenom) * 100);
  const siteDenom = Math.max(1, totalWebsites);

  return (
    <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg divide-y divide-[#D6D0C4] h-full flex flex-col">
      <div className="p-6 space-y-5 flex-1">
        <div>
          <h3 className="text-sm font-semibold text-[#1A1715]">Plan Distribution</h3>
          <p className="text-xs text-[#524C44] mt-0.5">Active Free and Standard accounts</p>
        </div>

        {/* Stacked proportional bar */}
        <div className="h-3 w-full bg-[#EFECE5] rounded-sm overflow-hidden flex">
          {standardUsers > 0 && (
            <div
              className="h-full bg-[#C55221] transition-all duration-500"
              style={{ width: `${(standardUsers / userDenom) * 100}%` }}
            />
          )}
          {freeUsers > 0 && (
            <div
              className="h-full bg-[#1A1715]/20 transition-all duration-500"
              style={{ width: `${(freeUsers / userDenom) * 100}%` }}
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 pt-1">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-[#524C44]">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C55221] shrink-0" />
              <span>Standard</span>
            </div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="font-display-impeccable text-2xl font-bold text-[#1A1715]">
                {standardUsers}
              </span>
              <span className="font-mono text-xs text-[#524C44]">{standardPct}%</span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-[#524C44]">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#1A1715]/25 shrink-0" />
              <span>Free</span>
            </div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="font-display-impeccable text-2xl font-bold text-[#1A1715]">
                {freeUsers}
              </span>
              <span className="font-mono text-xs text-[#524C44]">{freePct}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1A1715]">Template Usage</h3>
          <p className="text-xs text-[#524C44] mt-0.5">Active wedding sites by layout</p>
        </div>

        <div className="space-y-3.5">
          {[
            { label: 'Essential Modern', count: templateStats.template1, bar: 'bg-[#1A1715]' },
            { label: 'Custom Canvas', count: templateStats.custom, bar: 'bg-[#C55221]' },
          ].map((item) => {
            const pct = Math.round((item.count / siteDenom) * 100);
            return (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#1A1715] font-medium">{item.label}</span>
                  <span className="font-mono text-[#524C44]">
                    {item.count} · {pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#EFECE5] rounded-sm overflow-hidden">
                  <div
                    className={`h-full ${item.bar} transition-all duration-500`}
                    style={{ width: `${(item.count / siteDenom) * 100}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
