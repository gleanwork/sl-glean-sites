import { useState, useMemo } from 'react';
import type { AdminUser } from '@/lib/api/admin-api';
import { ChevronUp, ChevronDown } from 'lucide-react';

type SortField = 'userName' | 'totalRuns' | 'sitesCreated' | 'lastActive';

interface Props {
  users: AdminUser[];
  onSelect: (userId: string) => void;
}

export default function UsersTable({ users, onSelect }: Props) {
  const [sortField, setSortField] = useState<SortField>('totalRuns');
  const [sortAsc, setSortAsc] = useState(false);

  const sorted = useMemo(() => {
    return [...users].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'userName': cmp = a.userName.localeCompare(b.userName); break;
        case 'totalRuns': cmp = (a.totalRuns || 0) - (b.totalRuns || 0); break;
        case 'sitesCreated': cmp = (a.sitesCreated || 0) - (b.sitesCreated || 0); break;
        case 'lastActive': cmp = new Date(a.lastActive || 0).getTime() - new Date(b.lastActive || 0).getTime(); break;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [users, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortAsc((p) => !p);
    else { setSortField(field); setSortAsc(false); }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return null;
    return sortAsc ? <ChevronUp className="w-3 h-3 inline ml-0.5" /> : <ChevronDown className="w-3 h-3 inline ml-0.5" />;
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <Th onClick={() => toggleSort('userName')}>Name <SortIcon field="userName" /></Th>
            <th className="text-left py-2 px-3 text-xs font-medium text-faint">Email</th>
            <Th onClick={() => toggleSort('sitesCreated')}>Sites <SortIcon field="sitesCreated" /></Th>
            <Th onClick={() => toggleSort('totalRuns')}>Runs <SortIcon field="totalRuns" /></Th>
            <Th onClick={() => toggleSort('lastActive')}>Last Active <SortIcon field="lastActive" /></Th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((u) => (
            <tr
              key={u.userId}
              onClick={() => onSelect(u.userId)}
              className="border-b border-border-subtle hover:bg-surface-tertiary/50 cursor-pointer transition-colors"
            >
              <td className="py-2.5 px-3 font-medium text-heading">{u.userName}</td>
              <td className="py-2.5 px-3 text-muted">{u.email}</td>
              <td className="py-2.5 px-3 text-heading">{u.sitesCreated || 0}</td>
              <td className="py-2.5 px-3 text-heading">{u.totalRuns || 0}</td>
              <td className="py-2.5 px-3 text-faint">
                {u.lastActive ? formatDate(u.lastActive) : '—'}
              </td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-muted">No users found</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Th({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <th
      onClick={onClick}
      className="text-left py-2 px-3 text-xs font-medium text-faint cursor-pointer hover:text-heading transition-colors select-none"
    >
      {children}
    </th>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
