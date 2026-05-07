import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/lib/auth/AuthContext';
import { useScrollLock } from '@/lib/utils/useScrollLock';
import { useToastStore } from '@/lib/store/toast-store';
import * as sitesApi from '@/lib/api/sites-api';
import type { ShareRecord } from '@/lib/api/sites-api';
import type { SiteVisibility } from '@/lib/types/site';
import { X, Search, Share2, Globe, Lock, Users, Loader2, UserMinus, AlertTriangle } from 'lucide-react';

interface Props {
  /** Server-assigned API UUID for API calls */
  siteId: string;
  siteName: string;
  visibility: SiteVisibility;
  shares: ShareRecord[];
  sharesLoading: boolean;
  onShareUser: (person: { userId: string; name: string }) => void;
  onRevokeUser: (userId: string) => void;
  onVisibilityChange: (v: SiteVisibility) => void;
  onClose: () => void;
}

interface AutocompletePerson {
  name?: string;
  email?: string;
  title?: string;
  metadata?: {
    email?: string;
    title?: string;
  };
}

interface AutocompleteResult {
  resultType?: string;
  structuredResult?: {
    person?: AutocompletePerson;
  };
  person?: AutocompletePerson;
}

export default function SharePopover({
  siteId, siteName, visibility, shares, sharesLoading,
  onShareUser, onRevokeUser, onVisibilityChange, onClose,
}: Props) {
  const { gleanToken } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ userId: string; name: string; title?: string; email?: string }>>([]);
  const [searching, setSearching] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useScrollLock(true);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 120);
    return () => clearTimeout(t);
  }, []);

  // Debounced people search using Glean Autocomplete API
  const handleSearchChange = useCallback((query: string) => {
    setSearchQuery(query);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    if (!query.trim()) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    searchTimerRef.current = setTimeout(async () => {
      if (!gleanToken) { setSearching(false); return; }
      try {
        const resp = await fetch('/glean-api/rest/api/v1/autocomplete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${gleanToken}`,
            'X-Glean-Auth-Type': 'OAUTH',
          },
          body: JSON.stringify({ query }),
        });
        if (!resp.ok) { setSearching(false); return; }
        const data = await resp.json();
        const results = Array.isArray(data.results)
          ? (data.results as AutocompleteResult[])
          : [];
        const people = results
          .filter((r) => {
            const p = r.structuredResult?.person || r.person;
            return r.resultType === 'ENTITY' && !!p;
          })
          .map((r) => {
            const p = r.structuredResult?.person || r.person;
            return {
              userId: p?.metadata?.email || p?.email || '',
              name: p?.name || p?.metadata?.email || p?.email || '',
              title: p?.metadata?.title || p?.title || undefined,
              email: p?.metadata?.email || p?.email || undefined,
            };
          })
          .filter((p: { userId: string }) => p.userId && !shares.some((s) => s.userId === p.userId));
        setSearchResults(people);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
  }, [gleanToken, shares]);

  const handleSelectUser = useCallback((person: { userId: string; name: string }) => {
    setSearchQuery('');
    setSearchResults([]);
    onShareUser(person);
  }, [onShareUser]);

  const handlePublish = useCallback(() => {
    setConfirmPublish(false);
    onVisibilityChange('published');
    sitesApi.setVisibility(siteId, 'published').catch(() => {
      useToastStore.getState().addToast('Publish saved locally. Server sync will retry on next load.', 'warning');
    });
  }, [siteId, onVisibilityChange]);

  const handleUnpublish = useCallback(() => {
    const newVis = shares.length > 0 ? 'shared' : 'private';
    onVisibilityChange(newVis);
    sitesApi.setVisibility(siteId, newVis).catch(() => {
      useToastStore.getState().addToast('Unpublish saved locally. Server sync will retry on next load.', 'warning');
    });
  }, [siteId, shares.length, onVisibilityChange]);

  const handleEsc = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  }, [onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [handleEsc]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div className="relative w-full max-w-md mx-4 max-h-[80vh] flex flex-col bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-heading">Share "{siteName}"</h2>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* People search */}
          <div>
            <label className="block text-xs font-medium text-heading mb-1.5">Share with people</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search by name or email..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
              />
              {searching && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint animate-spin" />
              )}
            </div>
            {searchResults.length > 0 && (
              <div className="mt-1.5 rounded-lg border border-border bg-surface card-shadow overflow-hidden">
                {searchResults.map((person) => (
                  <button
                    key={person.userId}
                    onClick={() => handleSelectUser(person)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-surface-tertiary transition-colors cursor-pointer text-left"
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/10 flex items-center justify-center text-accent text-xs font-semibold shrink-0">
                      {person.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-heading truncate">{person.name}</p>
                      <p className="text-[11px] text-faint truncate">
                        {[person.title, person.email].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Shared with list */}
          {(shares.length > 0 || sharesLoading) && (
            <div>
              <h3 className="text-xs font-semibold text-heading uppercase tracking-wider mb-2">
                Shared with ({shares.length})
              </h3>
              {visibility === 'published' && (
                <div className="flex items-start gap-2 mb-2.5 px-3 py-2 rounded-lg bg-green-500/5 border border-green-500/20">
                  <Globe className="w-3.5 h-3.5 text-green-500 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-muted leading-relaxed">
                    This site is published to everyone. Individual shares are preserved and will take effect if you unpublish.
                  </p>
                </div>
              )}
              {sharesLoading ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="w-4 h-4 text-faint animate-spin" />
                </div>
              ) : (
                <div className="space-y-1.5">
                  {shares.map((share) => (
                    <div
                      key={share.userId}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg bg-surface-secondary/50 group"
                    >
                      <div className="w-7 h-7 rounded-full bg-accent/10 flex items-center justify-center text-accent text-[11px] font-semibold shrink-0">
                        {share.userName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-heading truncate">{share.userName}</p>
                      </div>
                      <button
                        onClick={() => onRevokeUser(share.userId)}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-faint hover:text-danger hover:bg-danger/10 transition-colors cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100"
                        title="Revoke access"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Visibility controls */}
          <div className="pt-3 border-t border-border-subtle">
            <h3 className="text-xs font-semibold text-heading uppercase tracking-wider mb-3">Visibility</h3>

            <div className="flex items-center gap-3 mb-3">
              <VisibilityBadge visibility={visibility} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-heading font-medium">
                  {visibility === 'published' ? 'Published to everyone' : visibility === 'shared' ? 'Shared with specific people' : 'Private — only you'}
                </p>
                <p className="text-[11px] text-faint">
                  {visibility === 'published'
                    ? 'Anyone in the organization can find and use this site.'
                    : visibility === 'shared'
                      ? `${shares.length} people have access.`
                      : 'Only you can see this site.'}
                </p>
              </div>
            </div>

            {visibility !== 'published' ? (
              !confirmPublish ? (
                <button
                  onClick={() => setConfirmPublish(true)}
                  className="w-full flex items-center justify-center gap-1.5 h-9 rounded-lg border border-border text-sm text-heading font-medium hover:bg-surface-tertiary transition-colors cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Publish to everyone
                </button>
              ) : (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                  <div className="flex items-start gap-2 mb-3">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-xs text-heading">
                      Publishing makes the site layout visible to everyone in the organization. Each person will see their own data.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setConfirmPublish(false)}
                      className="flex-1 h-8 rounded-md text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handlePublish}
                      className="flex-1 h-8 rounded-md bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors cursor-pointer"
                    >
                      Confirm Publish
                    </button>
                  </div>
                </div>
              )
            ) : (
              <button
                onClick={handleUnpublish}
                className="w-full flex items-center justify-center gap-1.5 h-9 rounded-lg border border-border text-sm text-muted font-medium hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Unpublish
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ─── Visibility Badge ────────────────────────────────────────────────────────

export function VisibilityBadge({ visibility, size = 'md' }: { visibility: SiteVisibility; size?: 'sm' | 'md' }) {
  const classes = size === 'sm' ? 'w-5 h-5 text-[10px]' : 'w-8 h-8 text-xs';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-4 h-4';

  switch (visibility) {
    case 'published':
      return (
        <div className={`${classes} rounded-lg bg-green-500/10 flex items-center justify-center shrink-0`}>
          <Globe className={`${iconSize} text-green-500`} />
        </div>
      );
    case 'shared':
      return (
        <div className={`${classes} rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0`}>
          <Users className={`${iconSize} text-blue-500`} />
        </div>
      );
    default:
      return (
        <div className={`${classes} rounded-lg bg-surface-tertiary flex items-center justify-center shrink-0`}>
          <Lock className={`${iconSize} text-faint`} />
        </div>
      );
  }
}
