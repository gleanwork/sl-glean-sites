import { useState, useEffect } from 'react';
import { Loader2, Save, Plus, X, Settings, Users, Bot } from 'lucide-react';
import * as configApi from '@/lib/api/config-api';
import { DATA_TYPE_LABELS, type DataType } from '@/lib/types/data-types';
import { useToastStore } from '@/lib/store/toast-store';

const AGENT_DATA_TYPES: DataType[] = [
  'table', 'metric', 'free_text', 'numbered_list', 'bulleted_list',
  'tiled_list', 'bar_graph', 'pie_chart', 'line_graph', 'document_list',
  'ticket_list', 'activity_feed', 'people_grid',
];

const SPECIAL_AGENTS = [
  { key: 'ai_element_builder', label: 'AI Element Builder' },
  { key: 'ai_site_builder', label: 'AI Site Builder' },
];

export default function ConfigTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [adminEmails, setAdminEmails] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [agentIds, setAgentIds] = useState<Record<string, string>>({});
  const [gleanInstance] = useState(import.meta.env.VITE_GLEAN_INSTANCE || '');

  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    configApi.fetchConfig().then((config) => {
      if (config.auth?.adminEmails) setAdminEmails(config.auth.adminEmails);
      if (config.agents) setAgentIds(config.agents);
    }).catch((err) => {
      addToast(`Failed to load config: ${err.message}`, 'error');
    }).finally(() => setLoading(false));
  }, [addToast]);

  const saveAdminEmails = async () => {
    setSaving('auth');
    try {
      await configApi.updateConfig('auth', { adminEmails });
      addToast('Admin emails saved', 'success');
    } catch (err) {
      addToast(`Failed: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    } finally {
      setSaving(null);
    }
  };

  const saveAgentIds = async () => {
    setSaving('agents');
    try {
      const cleaned = Object.fromEntries(
        Object.entries(agentIds).filter(([, v]) => v.trim()),
      );
      await configApi.updateConfig('agents', cleaned);
      addToast('Agent IDs saved', 'success');
    } catch (err) {
      addToast(`Failed: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    } finally {
      setSaving(null);
    }
  };

  const addEmail = () => {
    const email = newEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    if (adminEmails.includes(email)) {
      addToast('Email already in list', 'warning');
      return;
    }
    setAdminEmails([...adminEmails, email]);
    setNewEmail('');
  };

  const removeEmail = (email: string) => {
    setAdminEmails(adminEmails.filter((e) => e !== email));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 text-faint animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Glean Instance (display only) */}
      {gleanInstance && (
        <section className="bg-surface rounded-xl border border-border p-6">
          <div className="flex items-center gap-2 mb-3">
            <Settings className="w-4 h-4 text-muted" />
            <h3 className="text-sm font-semibold text-heading">Glean Instance</h3>
          </div>
          <p className="text-sm text-muted">
            <code className="bg-surface-secondary px-2 py-0.5 rounded text-xs">{gleanInstance}</code>
          </p>
          <p className="text-xs text-faint mt-1">
            Set at deployment time. Change in <code>.env.deploy</code> and redeploy.
          </p>
        </section>
      )}

      {/* Admin Emails */}
      <section className="bg-surface rounded-xl border border-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-muted" />
            <h3 className="text-sm font-semibold text-heading">Admin Users</h3>
          </div>
          <button
            onClick={saveAdminEmails}
            disabled={saving === 'auth'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
          >
            {saving === 'auth' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
            Save
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addEmail()}
              placeholder="admin@company.com"
              className="flex-1 rounded-lg border border-border bg-surface-secondary px-3 py-1.5 text-sm outline-none focus:border-accent"
            />
            <button
              onClick={addEmail}
              className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted hover:text-heading hover:border-border-hover transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>

          {adminEmails.length === 0 ? (
            <p className="text-xs text-faint italic">No admin emails configured</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {adminEmails.map((email) => (
                <span
                  key={email}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-3 py-1 text-xs text-accent"
                >
                  {email}
                  <button
                    onClick={() => removeEmail(email)}
                    className="text-accent/50 hover:text-accent cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <p className="text-xs text-faint">
            Users listed here can access the Admin dashboard and manage config. Changes take effect within 5 minutes.
          </p>
        </div>
      </section>

      {/* Agent IDs */}
      <section className="bg-surface rounded-xl border border-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-muted" />
            <h3 className="text-sm font-semibold text-heading">Agent IDs</h3>
          </div>
          <button
            onClick={saveAgentIds}
            disabled={saving === 'agents'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
          >
            {saving === 'agents' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
            Save
          </button>
        </div>

        <div className="space-y-3">
          <p className="text-xs text-faint mb-2">
            Map each data type to a Glean Agent. If blank, falls back to env-var or Chat API path.
          </p>

          <div className="grid gap-2">
            {AGENT_DATA_TYPES.map((dt) => (
              <div key={dt} className="flex items-center gap-3">
                <label className="w-36 text-xs text-muted shrink-0">{DATA_TYPE_LABELS[dt]}</label>
                <input
                  type="text"
                  value={agentIds[dt] || ''}
                  onChange={(e) => setAgentIds({ ...agentIds, [dt]: e.target.value })}
                  placeholder={`Agent ID for ${DATA_TYPE_LABELS[dt]}`}
                  className="flex-1 rounded-lg border border-border bg-surface-secondary px-3 py-1.5 text-xs outline-none focus:border-accent font-mono"
                />
              </div>
            ))}
          </div>

          {SPECIAL_AGENTS.length > 0 && (
            <>
              <div className="border-t border-border my-4" />
              <p className="text-xs text-faint mb-2">AI Builder Agents</p>
              <div className="grid gap-2">
                {SPECIAL_AGENTS.map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-3">
                    <label className="w-36 text-xs text-muted shrink-0">{label}</label>
                    <input
                      type="text"
                      value={agentIds[key] || ''}
                      onChange={(e) => setAgentIds({ ...agentIds, [key]: e.target.value })}
                      placeholder={`Agent ID for ${label}`}
                      className="flex-1 rounded-lg border border-border bg-surface-secondary px-3 py-1.5 text-xs outline-none focus:border-accent font-mono"
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
