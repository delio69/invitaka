import React from 'react';
import { Users, Globe, Unlock, Lock, BarChart2, Activity } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: React.ReactNode;
}

function StatCard({ title, value, description, icon }: StatCardProps) {
  return (
    <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-6 hover:border-[#C55221] transition-colors group">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44] block">
            {title}
          </span>
          <div className="font-display-impeccable text-3xl font-bold text-[#1A1715] tracking-tight tabular-nums">
            {value}
          </div>
          <p className="text-xs text-[#524C44] leading-snug">{description}</p>
        </div>
        <div className="w-10 h-10 bg-[#EFECE5] border border-[#D6D0C4] rounded-sm flex items-center justify-center text-[#1A1715] group-hover:bg-[#C55221] group-hover:text-white group-hover:border-[#C55221] transition-colors shrink-0">
          {icon}
        </div>
      </div>
    </div>
  );
}

interface AdminStatsOverviewProps {
  totalUsers: number;
  freeUsers: number;
  standardUsers: number;
  premiumUsers: number;
  totalWebsites: number;
  livePublished: number;
  templateStats: Record<string, number>;
}

export function AdminStatsOverview({
  totalUsers,
  freeUsers,
  standardUsers,
  premiumUsers,
  totalWebsites,
  livePublished,
  templateStats
}: AdminStatsOverviewProps) {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCard
          title="Total Designers"
          value={totalUsers}
          description={`${standardUsers + premiumUsers} active subscriptions`}
          icon={<Users className="w-4 h-4" />}
        />
        <StatCard
          title="Platform Reach"
          value={totalWebsites}
          description="Total wedding portals created"
          icon={<Globe className="w-4 h-4" />}
        />
        <StatCard
          title="Live Visibility"
          value={livePublished}
          description={`${Math.round((livePublished / (totalWebsites || 1)) * 100)}% public launch rate`}
          icon={<Unlock className="w-4 h-4" />}
        />
        <StatCard
          title="Draft Projects"
          value={totalWebsites - livePublished}
          description="Awaiting final configuration"
          icon={<Lock className="w-4 h-4" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-6 md:p-8">
          <div className="mb-6 pb-4 border-b border-[#D6D0C4]">
            <h3 className="font-display-impeccable text-base font-bold text-[#1A1715] flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-[#C55221]" />
              <span>Subscription Segments</span>
            </h3>
            <p className="text-xs text-[#524C44] mt-0.5">Account distribution by license tier</p>
          </div>

          <div className="space-y-5">
            {[
              { label: 'Free Tier', count: freeUsers, color: 'bg-[#D6D0C4]', text: 'text-[#524C44]' },
              { label: 'Standard License', count: standardUsers, color: 'bg-[#C55221]', text: 'text-[#C55221]' },
              { label: 'Premium Suite', count: premiumUsers, color: 'bg-[#CC8800]', text: 'text-[#8A5800]' }
            ].map(segment => (
              <div key={segment.label}>
                <div className="flex justify-between items-center text-xs mb-2 font-mono">
                  <span className="text-[#524C44] font-medium">{segment.label}</span>
                  <span className={`${segment.text} font-semibold tabular-nums`}>
                    {segment.count} ({Math.round((segment.count / (totalUsers || 1)) * 100)}%)
                  </span>
                </div>
                <div className="h-2 w-full bg-[#EFECE5] rounded-sm overflow-hidden border border-[#D6D0C4]">
                  <div
                    className={`h-full ${segment.color} transition-all duration-700`}
                    style={{ width: `${(segment.count / (totalUsers || 1)) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-6 md:p-8">
          <div className="mb-6 pb-4 border-b border-[#D6D0C4]">
            <h3 className="font-display-impeccable text-base font-bold text-[#1A1715] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#C55221]" />
              <span>Template Adoption</span>
            </h3>
            <p className="text-xs text-[#524C44] mt-0.5">Visual theme distribution across sites</p>
          </div>

          <div className="space-y-5">
            {Object.entries(templateStats).map(([id, count]) => (
              <div key={id}>
                <div className="flex justify-between items-center text-xs mb-2 font-mono">
                  <span className="text-[#524C44] font-medium">
                    {id === 'template-1' ? 'Essential Modern' : id === 'custom' ? 'Custom Canvas' : id}
                  </span>
                  <span className="text-[#1A1715] font-semibold tabular-nums">
                    {count} ({Math.round((count / (totalWebsites || 1)) * 100)}%)
                  </span>
                </div>
                <div className="h-2 w-full bg-[#EFECE5] rounded-sm overflow-hidden border border-[#D6D0C4]">
                  <div
                    className="h-full bg-[#C55221] transition-all duration-700"
                    style={{ width: `${(count / (totalWebsites || 1)) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
