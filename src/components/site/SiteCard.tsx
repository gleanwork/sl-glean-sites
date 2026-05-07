import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Site } from '@/lib/types/site';
import type { SubscriptionInfo } from '@/lib/api/user-api';
import { useUserStore } from '@/lib/store/user-store';
import { generateId } from '@/lib/utils/id';
import RunSelector from '@/components/site/RunSelector';
import VariableText from '@/components/shared/VariableText';
import { computeHasVariables } from '@/lib/utils/variables';
import {
  LayoutGrid, Calendar, ChevronRight, Trash2, Copy, Bookmark, Play,
  Globe, UserPlus, XCircle, Sparkles,
} from 'lucide-react';

// ─── Variant Types ───────────────────────────────────────────────────────────

export type SubscriptionOrigin = 'published' | 'shared' | 'template';

interface CreatedCardProps {
  variant: 'created';
  site: Site;
  onDelete?: (id: string) => void;
  onDuplicate?: (id: string) => void;
}

interface SubscribedCardProps {
  variant: 'subscribed';
  subscription: SubscriptionInfo;
  origin?: SubscriptionOrigin;
  onDuplicate?: (siteId: string) => void;
  onUnsubscribe?: (siteId: string) => void;
}

type Props = CreatedCardProps | SubscribedCardProps;

// ─── Main Component ──────────────────────────────────────────────────────────

export default function SiteCard(props: Props) {
  if (props.variant === 'created') return <CreatedSiteCard {...props} />;
  return <SubscribedSiteCard {...props} />;
}

// ─── Created Site Card ───────────────────────────────────────────────────────

function CreatedSiteCard({ site, onDelete, onDuplicate }: CreatedCardProps) {
  const navigate = useNavigate();
  const { getRuns, loadRuns, addRun, updateRun, deleteRun, deleteAllRuns, updateRunLastUsed } = useUserStore();
  const [showRunSelector, setShowRunSelector] = useState(false);

  useEffect(() => { loadRuns(site.id); }, [site.id, loadRuns]);

  const savedRuns = getRuns(site.id);
  const elementCount = site.elements.length;
  const savedRunCount = savedRuns.length;
  const hasVariables = computeHasVariables(site.elements, [site.name, site.description || '']);
  const updatedAt = new Date(site.updatedAt).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
  const visibilityBadge = site.visibility === 'published'
    ? { icon: Globe, label: 'Published', tooltip: 'You published this site to the entire organization', bg: 'bg-green-500/10', text: 'text-green-600' }
    : site.visibility === 'shared'
      ? { icon: UserPlus, label: 'Shared', tooltip: 'You shared this site with specific people', bg: 'bg-blue-500/10', text: 'text-blue-600' }
      : null;

  const handleRunButton = () => {
    if (hasVariables) setShowRunSelector(true);
    else navigate(`/sites/${site.id}/view`);
  };

  const goToViewerWithRun = (values: Record<string, string>, runName?: string, runId?: string) => {
    if (runId) updateRunLastUsed(site.id, runId);
    navigate(`/sites/${site.id}/view`, { state: { runValues: values, runName, runId } });
  };

  const handleSaveAndRun = (name: string, values: Record<string, string>) => {
    const now = new Date().toISOString();
    const newRun = { id: generateId(), name, values, createdAt: now, lastUsedAt: now };
    addRun(site.id, newRun);
    goToViewerWithRun(values, name, newRun.id);
  };

  const handleSaveOnly = (name: string, values: Record<string, string>) => {
    const now = new Date().toISOString();
    addRun(site.id, { id: generateId(), name, values, createdAt: now, lastUsedAt: now });
  };

  return (
    <>
      <div className="group bg-surface rounded-xl border border-border card-shadow hover:card-shadow-hover transition-all flex flex-col">
        <Link to={`/sites/${site.id}/view`} className="block p-4 flex-1">
          <div className="min-h-[130px] flex flex-col h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
                  <LayoutGrid className="w-4 h-4 text-accent" />
                </div>
                {visibilityBadge && (
                  <span
                    title={visibilityBadge.tooltip}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-default ${visibilityBadge.bg} ${visibilityBadge.text}`}
                  >
                    <visibilityBadge.icon className="w-3 h-3" />
                    {visibilityBadge.label}
                  </span>
                )}
                <span className="text-[11px] font-medium text-heading/60">by You</span>
              </div>
              <ChevronRight className="w-4 h-4 text-faint group-hover:text-muted transition-colors" />
            </div>
            <h3 className="text-sm font-semibold text-heading line-clamp-1" title={site.name}>
              <VariableText text={site.name} />
            </h3>
            {site.description && (
              <p className="text-xs text-muted mt-1 line-clamp-2">{site.description}</p>
            )}
            <div className="flex items-center gap-2 mt-auto pt-3 text-[11px] text-faint">
              <span>{elementCount} element{elementCount !== 1 ? 's' : ''}</span>
              {savedRunCount > 0 && (
                <span className="flex items-center gap-1">
                  <Bookmark className="w-3 h-3" />
                  {savedRunCount} run{savedRunCount !== 1 ? 's' : ''}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {updatedAt}
              </span>
            </div>
          </div>
        </Link>
        <div className="flex items-center border-t border-border-subtle px-2 py-1.5">
          <button
            onClick={handleRunButton}
            title="Run this site"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-accent font-medium hover:bg-accent/5 transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3" />
            {hasVariables && savedRunCount > 0 ? `Run (${savedRunCount})` : 'Run'}
          </button>
          {onDuplicate && (
            <button
              onClick={(e) => { e.stopPropagation(); onDuplicate(site.id); }}
              className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors ml-auto cursor-pointer"
              title="Create a copy of this site"
            >
              <Copy className="w-3 h-3" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(site.id); }}
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-danger hover:bg-danger/5 transition-colors cursor-pointer${onDuplicate ? '' : ' ml-auto'}`}
              title="Delete this site"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {showRunSelector && hasVariables && (
        <RunSelector
          site={site}
          savedRuns={savedRuns}
          onRun={(values, runName, runId) => goToViewerWithRun(values, runName, runId)}
          onSaveAndRun={handleSaveAndRun}
          onSave={handleSaveOnly}
          onUpdateRun={(runId, updates) => updateRun(site.id, runId, updates)}
          onDeleteRun={(runId) => deleteRun(site.id, runId)}
          onDeleteAllRuns={() => deleteAllRuns(site.id)}
          onClose={() => setShowRunSelector(false)}
        />
      )}
    </>
  );
}

// ─── Subscribed Site Card ────────────────────────────────────────────────────

function SubscribedSiteCard({ subscription, origin, onDuplicate, onUnsubscribe }: SubscribedCardProps) {
  const navigate = useNavigate();
  const { getRuns, loadRuns, addRun, updateRun, deleteRun, deleteAllRuns, updateRunLastUsed } = useUserStore();
  const [showRunSelector, setShowRunSelector] = useState(false);

  const siteId = subscription.siteId;
  const siteName = subscription.site?.name ?? 'Untitled Site';
  const authorName = subscription.site?.authorName ?? 'Unknown';
  const elements = useMemo(
    () => subscription.site?.elements ?? [],
    [subscription.site?.elements],
  );
  const elementCount = elements.length;
  const savedAt = formatDate(subscription.addedAt);

  useEffect(() => { loadRuns(siteId); }, [siteId, loadRuns]);

  const savedRuns = getRuns(siteId);
  const savedRunCount = savedRuns.length;
  const hasVariables = computeHasVariables(
    elements.filter((e): e is { id: string; instruction: string } => !!e.instruction),
    [siteName, subscription.site?.description || ''],
  );

  const isTemplate = origin === 'template';
  const isShared = origin === 'shared';
  const BadgeIcon = isTemplate ? Sparkles : isShared ? UserPlus : Globe;
  const badgeTooltip = isTemplate
    ? 'Centrally managed template by Glean'
    : isShared
      ? `${authorName} shared this site with you`
      : `${authorName} published this to the entire organization`;

  const handleRunButton = () => {
    if (hasVariables) setShowRunSelector(true);
    else navigate(`/sites/${siteId}/view`);
  };

  const goToViewerWithRun = (values: Record<string, string>, runName?: string, runId?: string) => {
    if (runId) updateRunLastUsed(siteId, runId);
    navigate(`/sites/${siteId}/view`, { state: { runValues: values, runName, runId } });
  };

  const handleSaveAndRun = (name: string, values: Record<string, string>) => {
    const now = new Date().toISOString();
    const newRun = { id: generateId(), name, values, createdAt: now, lastUsedAt: now };
    addRun(siteId, newRun);
    goToViewerWithRun(values, name, newRun.id);
  };

  const handleSaveOnly = (name: string, values: Record<string, string>) => {
    const now = new Date().toISOString();
    addRun(siteId, { id: generateId(), name, values, createdAt: now, lastUsedAt: now });
  };

  const runSelectorSite = useMemo((): Site => ({
    id: siteId,
    name: siteName,
    description: subscription.site?.description,
    visibility: 'private',
    variables: [],
    elements: elements
      .filter((e): e is { id: string; instruction: string } => !!e.instruction)
      .map((e) => ({ id: e.id, instruction: e.instruction, dataType: 'free_text' as const, dataTypeConfig: { type: 'free_text' as const } })),
    layout: [],
    authorId: '',
    authorName,
    createdAt: subscription.addedAt,
    updatedAt: subscription.addedAt,
  }), [siteId, siteName, subscription.site?.description, elements, authorName, subscription.addedAt]);

  return (
    <>
      <div className="group bg-surface rounded-xl border border-border card-shadow hover:card-shadow-hover transition-all flex flex-col">
        <Link to={`/sites/${siteId}/view`} className="block p-4 flex-1">
          <div className="min-h-[130px] flex flex-col h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div
                  title={badgeTooltip}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isTemplate ? 'bg-accent/10' : isShared ? 'bg-blue-500/10' : 'bg-green-500/10'}`}
                >
                  <BadgeIcon className={`w-4 h-4 ${isTemplate ? 'text-accent' : isShared ? 'text-blue-500' : 'text-green-600'}`} />
                </div>
                <span className={`text-[11px] font-medium ${isTemplate ? 'text-accent/80' : isShared ? 'text-blue-600/80' : 'text-green-600/80'}`}>by {authorName}</span>
              </div>
              <ChevronRight className="w-4 h-4 text-faint group-hover:text-muted transition-colors" />
            </div>
            <h3 className="text-sm font-semibold text-heading line-clamp-1" title={siteName}>
              {siteName}
            </h3>
            {subscription.site?.description && (
              <p className="text-xs text-muted mt-1 line-clamp-2">{subscription.site.description}</p>
            )}
            <div className="flex items-center gap-2 mt-auto pt-3 text-[11px] text-faint">
              {elementCount > 0 && <span>{elementCount} element{elementCount !== 1 ? 's' : ''}</span>}
              {savedRunCount > 0 && (
                <span className="flex items-center gap-1">
                  <Bookmark className="w-3 h-3" />
                  {savedRunCount} run{savedRunCount !== 1 ? 's' : ''}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {savedAt}
              </span>
            </div>
          </div>
        </Link>
        <div className="flex items-center border-t border-border-subtle px-2 py-1.5">
          <button
            onClick={handleRunButton}
            title="Run this site"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-accent font-medium hover:bg-accent/5 transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3" />
            {hasVariables && savedRunCount > 0 ? `Run (${savedRunCount})` : 'Run'}
          </button>
          {onDuplicate && (
            <button
              onClick={(e) => { e.stopPropagation(); onDuplicate(siteId); }}
              className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors ml-auto cursor-pointer"
              title="Create your own copy of this site"
            >
              <Copy className="w-3 h-3" />
            </button>
          )}
          {onUnsubscribe && (
            <button
              onClick={(e) => { e.stopPropagation(); onUnsubscribe(siteId); }}
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer${onDuplicate ? '' : ' ml-auto'}`}
              title="Remove from My Sites"
            >
              <XCircle className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {showRunSelector && hasVariables && (
        <RunSelector
          site={runSelectorSite}
          savedRuns={savedRuns}
          onRun={(values, runName, runId) => goToViewerWithRun(values, runName, runId)}
          onSaveAndRun={handleSaveAndRun}
          onSave={handleSaveOnly}
          onUpdateRun={(runId, updates) => updateRun(siteId, runId, updates)}
          onDeleteRun={(runId) => deleteRun(siteId, runId)}
          onDeleteAllRuns={() => deleteAllRuns(siteId)}
          onClose={() => setShowRunSelector(false)}
        />
      )}
    </>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}
