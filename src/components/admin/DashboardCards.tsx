import { LayoutGrid, Play, Users, Globe, Share2 } from 'lucide-react';
import type { AdminSite } from '@/lib/api/admin-api';

interface Props {
  sites: AdminSite[];
  totalRuns: number;
  activeUsers: number;
  days: number;
}

export default function DashboardCards({ sites, totalRuns, activeUsers, days }: Props) {
  const published = sites.filter((s) => s.visibility === 'published').length;
  const shared = sites.filter((s) => s.visibility === 'shared').length;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
      <MetricCard
        label="Sites"
        value={sites.length}
        icon={<LayoutGrid className="w-5 h-5 text-accent" />}
      />
      <MetricCard
        label={`Runs (${days}d)`}
        value={totalRuns}
        icon={<Play className="w-5 h-5 text-green-500" />}
      />
      <MetricCard
        label={`Active Users (${days}d)`}
        value={activeUsers}
        icon={<Users className="w-5 h-5 text-blue-500" />}
      />
      <MetricCard
        label="Published"
        value={published}
        icon={<Globe className="w-5 h-5 text-purple-500" />}
      />
      <MetricCard
        label="Shared"
        value={shared}
        icon={<Share2 className="w-5 h-5 text-amber-500" />}
      />
    </div>
  );
}

function MetricCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="bg-surface rounded-xl border border-border p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-faint uppercase tracking-wider">{label}</span>
        {icon}
      </div>
      <p className="text-2xl font-bold text-heading">{(value ?? 0).toLocaleString()}</p>
    </div>
  );
}
