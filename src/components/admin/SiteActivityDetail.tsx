import { useState, useEffect } from 'react';
import { fetchSiteActivity, type ActivityEvent } from '@/lib/api/admin-api';
import RunsChart from './RunsChart';
import { ArrowLeft, Loader2 } from 'lucide-react';

interface Props {
  siteId: string;
  onBack: () => void;
}

export default function SiteActivityDetail({ siteId, onBack }: Props) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [dailyRuns, setDailyRuns] = useState<Array<{ date: string; count: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchSiteActivity(siteId, 30)
      .then((data) => {
        setEvents(data.events || []);
        setDailyRuns(data.dailyRuns || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [siteId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-5 h-5 text-faint animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-muted hover:text-heading transition-colors cursor-pointer mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Sites
      </button>

      <h3 className="text-base font-semibold text-heading mb-4">Site Activity (30 days)</h3>

      <div className="bg-surface rounded-xl border border-border p-4 mb-6">
        <h4 className="text-xs font-semibold text-faint uppercase tracking-wider mb-3">Runs per Day</h4>
        <RunsChart data={dailyRuns} label="Runs" />
      </div>

      <div className="bg-surface rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border-subtle">
          <h4 className="text-xs font-semibold text-faint uppercase tracking-wider">Recent Events</h4>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {events.length > 0 ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border-subtle">
                  <th className="text-left py-2 px-4 text-xs font-medium text-faint">Type</th>
                  <th className="text-left py-2 px-4 text-xs font-medium text-faint">User</th>
                  <th className="text-left py-2 px-4 text-xs font-medium text-faint">Time</th>
                </tr>
              </thead>
              <tbody>
                {events.slice(0, 50).map((ev, i) => (
                  <tr key={i} className="border-b border-border-subtle last:border-0">
                    <td className="py-2 px-4">
                      <EventTypeBadge type={ev.eventType} />
                    </td>
                    <td className="py-2 px-4 text-muted">{ev.userName}</td>
                    <td className="py-2 px-4 text-faint text-xs">{formatDateTime(ev.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="py-8 text-center text-muted text-sm">No events recorded</div>
          )}
        </div>
      </div>
    </div>
  );
}

function EventTypeBadge({ type }: { type: string }) {
  const colors: Record<string, string> = {
    SITE_RUN: 'bg-green-500/10 text-green-600',
    SITE_VIEW: 'bg-blue-500/10 text-blue-600',
    SITE_CREATE: 'bg-accent/10 text-accent',
    SITE_SHARE: 'bg-purple-500/10 text-purple-600',
    SITE_PUBLISH: 'bg-amber-500/10 text-amber-600',
    SITE_DUPLICATE: 'bg-cyan-500/10 text-cyan-600',
  };
  return (
    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${colors[type] || 'bg-surface-tertiary text-faint'}`}>
      {(type ?? 'UNKNOWN').replace('SITE_', '')}
    </span>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
}
