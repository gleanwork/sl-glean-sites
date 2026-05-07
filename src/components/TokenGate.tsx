import { useState } from 'react';
import { setGleanToken, setGleanInstance } from '@/lib/glean/storage';

/**
 * Manual token entry form — used in dev mode when SSO is not configured.
 * After successful submission, reloads the page so AuthContext re-initializes
 * with the newly stored credentials.
 */
export default function TokenGate() {
  const [instance, setInstanceInput] = useState('');
  const [token, setTokenInput] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedInstance = instance.trim().toLowerCase();
    const trimmedToken = token.trim();

    if (!trimmedInstance) {
      setError('Please enter your Glean instance name');
      return;
    }
    if (!trimmedToken) {
      setError('Please enter your Glean API token');
      return;
    }
    if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(trimmedInstance) && trimmedInstance.length > 1) {
      setError('Instance name should only contain lowercase letters, numbers, and hyphens');
      return;
    }

    setGleanInstance(trimmedInstance);
    setGleanToken(trimmedToken);
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-surface-secondary flex items-center justify-center">
      <div className="w-full max-w-md mx-4">
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-heading mb-1">Connect to Glean</h1>
          <p className="text-sm text-muted text-center">
            Enter your Glean connection details to get started
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-surface rounded-2xl card-shadow p-6 border border-border">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-heading mb-2">
                Glean Instance
              </label>
              <div className="flex items-center gap-0">
                <input
                  type="text"
                  value={instance}
                  onChange={(e) => { setInstanceInput(e.target.value); setError(''); }}
                  placeholder="company-name"
                  className="flex-1 h-11 px-4 rounded-l-lg bg-surface-tertiary border border-r-0 border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                  autoFocus
                />
                <div className="h-11 px-3 rounded-r-lg bg-surface-tertiary border border-l-0 border-border text-xs text-faint flex items-center whitespace-nowrap select-none">
                  -be.glean.com
                </div>
              </div>
              <p className="text-[11px] text-faint mt-1">
                The instance name from your Glean URL
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-heading mb-2">
                API Token
              </label>
              <input
                type="password"
                value={token}
                onChange={(e) => { setTokenInput(e.target.value); setError(''); }}
                placeholder="Paste your token here..."
                className="w-full h-11 px-4 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
              />
              <p className="text-[11px] text-faint mt-1">
                Find both in Glean → Settings → API Tokens
              </p>
            </div>
          </div>

          {error && <p className="text-xs text-danger mt-3">{error}</p>}

          <button
            type="submit"
            className="w-full mt-5 h-11 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer"
          >
            Connect
          </button>
        </form>
      </div>
    </div>
  );
}
