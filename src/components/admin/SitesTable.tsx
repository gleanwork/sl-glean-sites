import { useState, useMemo } from 'react';
import type { AdminSite } from '@/lib/api/admin-api';
import { VisibilityBadge } from '@/components/site/SharePopover';
import { ChevronUp, ChevronDown, Search, X } from 'lucide-react';

type SortField = 'name' | 'authorName' | 'totalRuns' | 'totalViews' | 'createdAt' | 'lastRunAt';
type VisibilityFilter = 'all' | 'private' | 'shared' | 'published';

interface Props {
  sites: AdminSite[];
  onSelect: (siteId: string) => void;
}

export default function SitesTable({ sites, onSelect }: Props) {
  const [sortField, setSortField] = useState<SortField>('totalRuns');
  const [sortAsc, setSortAsc] = useState(false);
  const [search, setSearch] = useState('');
  const [visFilter, setVisFilter] = useState<VisibilityFilter>('all');

  const filtered = useMemo(() => {
    let list = sites;

    if (visFilter !== 'all') {
      list = list.filter((s) => s.visibility === visFilter);
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) =>
          (s.name || '').toLowerCase().includes(q) ||
          (s.authorName || '').toLowerCase().includes(q),
      );
    }

    return list;
  }, [sites, search, visFilter]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'name': cmp = (a.name || '').localeCompare(b.name || ''); break;
        case 'authorName': cmp = (a.authorName || '').localeCompare(b.authorName || ''); break;
        case 'totalRuns': cmp = (a.totalRuns || 0) - (b.totalRuns || 0); break;
        case 'totalViews': cmp = (a.totalViews || 0) - (b.totalViews || 0); break;
        case 'createdAt': cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); break;
        case 'lastRunAt': cmp = new Date(a.lastRunAt || 0).getTime() - new Date(b.lastRunAt || 0).getTime(); break;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [filtered, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortAsc((p) => !p);
    else { setSortField(field); setSortAsc(false); }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return null;
    return sortAsc ? <ChevronUp className="w-3 h-3 inline ml-0.5" /> : <ChevronDown className="w-3 h-3 inline ml-0.5" />;
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center gap-3 p-3 border-b border-border">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint" />
          <input
            type="text"
            placeholder="Search by name or author..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-8 py-1.5 text-sm bg-surface-secondary border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-accent/40 text-heading placeholder:text-faint"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-surface-tertiary text-faint hover:text-heading transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <select
          value={visFilter}
          onChange={(e) => setVisFilter(e.target.value as VisibilityFilter)}
          className="text-xs bg-surface-secondary border border-border rounded-lg px-2.5 py-1.5 text-heading focus:outline-none focus:ring-1 focus:ring-accent/40 cursor-pointer"
        >
          <option value="all">All visibility</option>
          <option value="private">Private</option>
          <option value="shared">Shared</option>
          <option value="published">Published</option>
        </select>

        <span className="text-xs text-faint ml-auto">
          {sorted.length} of {sites.length} sites
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <Th onClick={() => toggleSort('name')}>Name <SortIcon field="name" /></Th>
              <Th onClick={() => toggleSort('authorName')}>Author <SortIcon field="authorName" /></Th>
              <th className="text-left py-2 px-3 text-xs font-medium text-faint">Visibility</th>
              <Th onClick={() => toggleSort('totalRuns')}>Runs <SortIcon field="totalRuns" /></Th>
              <Th onClick={() => toggleSort('totalViews')}>Views <SortIcon field="totalViews" /></Th>
              <Th onClick={() => toggleSort('lastRunAt')}>Last Run <SortIcon field="lastRunAt" /></Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((site) => (
              <tr
                key={site.siteId}
                onClick={() => onSelect(site.siteId)}
                className="border-b border-border-subtle hover:bg-surface-tertiary/50 cursor-pointer transition-colors"
              >
                <td className="py-2.5 px-3 font-medium text-heading">{site.name || '(unnamed)'}</td>
                <td className="py-2.5 px-3 text-muted">{site.authorName || '—'}</td>
                <td className="py-2.5 px-3">
                  <VisibilityBadge visibility={site.visibility} size="sm" />
                </td>
                <td className="py-2.5 px-3 text-heading">{site.totalRuns || 0}</td>
                <td className="py-2.5 px-3 text-heading">{site.totalViews || 0}</td>
                <td className="py-2.5 px-3 text-faint">
                  {site.lastRunAt ? formatDate(site.lastRunAt) : '—'}
                </td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted">
                  {search || visFilter !== 'all' ? 'No sites match your filters' : 'No sites found'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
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
