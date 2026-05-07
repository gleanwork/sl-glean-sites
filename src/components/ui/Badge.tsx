// ─── Badge Components ────────────────────────────────────────────────────────
// StatusBadge: semantic color-coded status chip (e.g., "In Progress" = blue)
// PriorityDot: small colored circle indicating ticket priority

// ─── Status Badge ────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, string> = {
  'To Do': 'bg-slate-100 text-slate-600',
  'In Progress': 'bg-blue-50 text-blue-700',
  'In Review': 'bg-amber-50 text-amber-700',
  Done: 'bg-emerald-50 text-emerald-700',
};

function getStatusStyle(status: string): string {
  if (STATUS_STYLES[status]) return STATUS_STYLES[status];
  const s = status.toLowerCase();
  if (s.includes('progress') || s.includes('active') || s.includes('roadmap')) return 'bg-blue-50 text-blue-700';
  if (s.includes('review') || s.includes('waiting') || s.includes('pending') || s.includes('scheduled')) return 'bg-amber-50 text-amber-700';
  if (s.includes('done') || s.includes('closed') || s.includes('resolved') || s.includes('complete') || s.includes('won')) return 'bg-emerald-50 text-emerald-700';
  if (s.includes('backlog') || s.includes('open') || s.includes('to do') || s.includes('todo') || s.includes('new')) return 'bg-slate-100 text-slate-600';
  if (s.includes('block') || s.includes('cancel') || s.includes('lost') || s.includes('fail')) return 'bg-red-50 text-red-700';
  return 'bg-gray-100 text-gray-600';
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${getStatusStyle(status)}`}>
      {status}
    </span>
  );
}

// ─── Priority Dot ────────────────────────────────────────────────────────────

const PRIORITY_COLORS: Record<string, string> = {
  Critical: '#EF4444',
  Highest: '#EF4444',
  High: '#F97316',
  Medium: '#EAB308',
  Low: '#6B7280',
  Lowest: '#94A3B8',
};

export function PriorityDot({ priority }: { priority: string }) {
  const color = PRIORITY_COLORS[priority] || '#6B7280';
  return (
    <span
      className="inline-block w-2 h-2 rounded-full shrink-0"
      style={{ backgroundColor: color }}
      title={priority}
    />
  );
}
