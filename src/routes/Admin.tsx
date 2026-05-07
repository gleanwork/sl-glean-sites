import { useState, useEffect, useCallback } from 'react';
import * as adminApi from '@/lib/api/admin-api';
import DashboardCards from '@/components/admin/DashboardCards';
import SitesTable from '@/components/admin/SitesTable';
import UsersTable from '@/components/admin/UsersTable';
import SiteActivityDetail from '@/components/admin/SiteActivityDetail';
import UserActivityDetail from '@/components/admin/UserActivityDetail';
import ConfigTab from '@/components/admin/ConfigTab';
import ActivityChart from '@/components/admin/ActivityChart';
import { Shield, Loader2, AlertTriangle, RotateCcw } from 'lucide-react';

const PERIOD_OPTIONS = [30, 60, 90, 180, 365] as const;
type Period = typeof PERIOD_OPTIONS[number];
type Tab = 'sites' | 'users' | 'config';

export default function Admin() {
  const [activeTab, setActiveTab] = useState<Tab>('sites');
  const [period, setPeriod] = useState<Period>(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<adminApi.DashboardMetrics | null>(null);
  const [sites, setSites] = useState<adminApi.AdminSite[]>([]);
  const [users, setUsers] = useState<adminApi.AdminUser[]>([]);

  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const loadData = useCallback((days: number) => {
    setLoading(true);
    setError(null);
    Promise.all([
      adminApi.fetchDashboard(days),
      adminApi.fetchAllSites(),
      adminApi.fetchAllUsers(),
    ])
      .then(([m, s, u]) => {
        setMetrics(m);
        setSites(s.sites);
        setUsers(u.users);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load admin data');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadData(period); }, [loadData, period]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 text-faint animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <AlertTriangle className="w-8 h-8 text-danger" />
        <p className="text-sm text-muted">{error}</p>
        <button
          onClick={() => loadData(period)}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
          <Shield className="w-5 h-5 text-accent" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-heading">Admin Dashboard</h1>
          <p className="text-sm text-muted">Usage analytics, site management, and configuration</p>
        </div>
      </div>

      {/* Period Selector + Summary Cards */}
      {metrics && activeTab !== 'config' && (
        <>
          <div className="flex items-center gap-1 mb-4 bg-surface-secondary rounded-lg p-0.5 w-fit border border-border">
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  period === p
                    ? 'bg-surface text-heading shadow-sm'
                    : 'text-muted hover:text-heading'
                }`}
              >
                {p >= 365 ? '1y' : `${p}d`}
              </button>
            ))}
          </div>

          <DashboardCards
            sites={sites}
            totalRuns={metrics.totalRuns}
            activeUsers={metrics.activeUsers}
            days={period}
          />

          <ActivityChart daily={metrics.daily} />
        </>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-border mb-6">
        <TabButton active={activeTab === 'sites'} onClick={() => { setActiveTab('sites'); setSelectedSiteId(null); }}>
          Site Analytics
          {sites.length > 0 && <span className="text-[11px] text-faint ml-1">{sites.length}</span>}
        </TabButton>
        <TabButton active={activeTab === 'users'} onClick={() => { setActiveTab('users'); setSelectedUserId(null); }}>
          Users
          {users.length > 0 && <span className="text-[11px] text-faint ml-1">{users.length}</span>}
        </TabButton>
        <TabButton active={activeTab === 'config'} onClick={() => setActiveTab('config')}>
          Config
        </TabButton>
      </div>

      {/* Sites Tab */}
      {activeTab === 'sites' && (
        selectedSiteId ? (
          <SiteActivityDetail siteId={selectedSiteId} onBack={() => setSelectedSiteId(null)} />
        ) : (
          <div className="bg-surface rounded-xl border border-border overflow-hidden">
            <SitesTable sites={sites} onSelect={setSelectedSiteId} />
          </div>
        )
      )}

      {/* Users Tab */}
      {activeTab === 'users' && (
        selectedUserId ? (
          <UserActivityDetail userId={selectedUserId} onBack={() => setSelectedUserId(null)} />
        ) : (
          <div className="bg-surface rounded-xl border border-border overflow-hidden">
            <UsersTable users={users} onSelect={setSelectedUserId} />
          </div>
        )
      )}

      {/* Config Tab */}
      {activeTab === 'config' && <ConfigTab />}
    </div>
  );
}

function TabButton({ active, onClick, children }: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`pb-2.5 text-sm font-medium transition-colors cursor-pointer border-b-2 ${
        active
          ? 'text-accent border-accent'
          : 'text-muted border-transparent hover:text-heading'
      }`}
    >
      {children}
    </button>
  );
}
