import type { TicketListResult } from '@/lib/types/data-types';
import SourceLogo from '@/components/ui/SourceLogo';
import Avatar from '@/components/ui/Avatar';
import { StatusBadge, PriorityDot } from '@/components/ui/Badge';

interface Props {
  data: TicketListResult;
}

const SOURCE_BG: Record<string, string> = {
  Jira: '#0052CC15',
  Zendesk: '#03363D15',
  Salesforce: '#00A1E015',
};

const isRealTicketId = (id: string) => /^[A-Z]+-\d+$/.test(id) || /^#?\d{4,}$/.test(id);

export default function TicketListRenderer({ data }: Props) {
  if (!data.tickets.length) return null;

  const source = data.ticketSource || 'Jira';
  const bgColor = SOURCE_BG[source] || '#94A3B815';

  return (
    <ul className="divide-y divide-border-subtle">
      {data.tickets.map((ticket, idx) => (
          <li
            key={`${ticket.id}-${idx}`}
            className="flex items-start gap-3 py-3 last:pb-0 first:pt-0 cursor-pointer hover:bg-surface-tertiary/50 -mx-1 px-1 rounded-lg transition-colors"
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: bgColor }}
            >
              <SourceLogo source={source} />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <PriorityDot priority={ticket.priority} />
                {ticket.url ? (
                  <a
                    href={ticket.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-heading hover:text-accent truncate block"
                    title={`${isRealTicketId(ticket.id) ? `${ticket.id}: ` : ''}${ticket.title}`}
                  >
                    {isRealTicketId(ticket.id) ? `${ticket.id}: ` : ''}{ticket.title}
                  </a>
                ) : (
                  <p className="text-sm font-medium text-heading truncate" title={`${isRealTicketId(ticket.id) ? `${ticket.id}: ` : ''}${ticket.title}`}>
                    {isRealTicketId(ticket.id) ? `${ticket.id}: ` : ''}{ticket.title}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <StatusBadge status={ticket.status} />
                <div className="flex items-center gap-1.5">
                  <Avatar initials={ticket.assigneeInitials} size="sm" color="#94A3B8" />
                  <span className="text-[11px] text-muted w-20 truncate" title={ticket.assignee}>{ticket.assignee}</span>
                </div>
              </div>
            </div>
          </li>
      ))}
    </ul>
  );
}
