import type { ActivityFeedResult } from '@/lib/types/data-types';
import SourceLogo from '@/components/ui/SourceLogo';

function formatRelativeTimestamp(isoStr: string): string {
  try {
    const date = new Date(isoStr);
    if (isNaN(date.getTime())) return isoStr;

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / 60_000);
    const diffHr = Math.floor(diffMs / 3_600_000);
    const diffDay = Math.floor(diffMs / 86_400_000);

    if (diffMin < 1) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    if (diffDay === 1) return 'yesterday';
    if (diffDay < 7) return `${diffDay}d ago`;

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return isoStr;
  }
}

function formatFullTimestamp(isoStr: string): string {
  try {
    const date = new Date(isoStr);
    if (isNaN(date.getTime())) return isoStr;
    return date.toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return isoStr;
  }
}

interface Props {
  data: ActivityFeedResult;
}

export default function ActivityFeedRenderer({ data }: Props) {
  return (
    <div className="space-y-0">
        {data.items.map((item, idx) => (
          <div key={item.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0 group/item">
            <div className="flex flex-col items-center shrink-0 w-4">
              <div className="mt-0.5">
                <SourceLogo source={item.source} size={14} />
              </div>
              {idx < data.items.length - 1 && (
                <div className="w-px flex-1 bg-border mt-1" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm text-body leading-relaxed">
                <span className="font-medium text-heading">{item.user}</span>
                {' '}
                <span className="text-muted">{item.action}</span>
                {' '}
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-heading hover:text-accent transition-colors"
                  >
                    {item.target}
                  </a>
                ) : (
                  <span className="font-medium text-heading">{item.target}</span>
                )}
              </p>
              <p
                className="text-[11px] text-faint mt-0.5"
                title={formatFullTimestamp(item.timestamp)}
              >
                {formatRelativeTimestamp(item.timestamp)}
              </p>
            </div>
          </div>
        ))}
    </div>
  );
}
