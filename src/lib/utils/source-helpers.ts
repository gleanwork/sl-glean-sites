// ─── Source Identity Helpers ──────────────────────────────────────────────────
// Maps datasource names (from Glean API responses) to human-readable names,
// brand colors, and provides utility formatters.

// ─── Source Color Map ────────────────────────────────────────────────────────

export const SOURCE_COLOR_MAP: Record<string, string> = {
  gdrive: '#4285F4',
  'google docs': '#4285F4',
  'google drive': '#4285F4',
  'google sheets': '#34A853',
  'google slides': '#F4B400',
  confluence: '#1868DB',
  notion: '#000000',
  figma: '#A259FF',
  jira: '#0052CC',
  github: '#24292E',
  slack: '#4A154B',
  salesforce: '#00A1E0',
  salescloud: '#00A1E0',
  gmail: '#EA4335',
  gmailnative: '#EA4335',
  dropbox: '#0061FF',
  sharepoint: '#0078D4',
  onedrive: '#0078D4',
  o365: '#D83B01',
  'google calendar': '#4285F4',
  gcal: '#4285F4',
  googlecalendar: '#4285F4',
  'microsoft teams': '#5059C9',
  microsoftteams: '#5059C9',
  'google chat': '#00AC47',
  gchat: '#00AC47',
  gong: '#7C3AED',
  zendesk: '#03363D',
  web: '#94A3B8',
  workflows: '#6366F1',
  linear: '#5E6AD2',
  asana: '#F06A6A',
};

// ─── Source Name Map ─────────────────────────────────────────────────────────

const SOURCE_NAME_MAP: Record<string, string> = {
  gdrive: 'Google Docs',
  'google docs': 'Google Docs',
  'google drive': 'Google Drive',
  'google sheets': 'Google Sheets',
  'google slides': 'Google Slides',
  confluence: 'Confluence',
  notion: 'Notion',
  figma: 'Figma',
  jira: 'Jira',
  github: 'GitHub',
  slack: 'Slack',
  salesforce: 'Salesforce',
  salescloud: 'Salesforce',
  gmail: 'Gmail',
  gmailnative: 'Gmail',
  dropbox: 'Dropbox',
  sharepoint: 'SharePoint',
  onedrive: 'OneDrive',
  o365: 'Office 365',
  gcal: 'Google Calendar',
  googlecalendar: 'Google Calendar',
  microsoftteams: 'Microsoft Teams',
  gchat: 'Google Chat',
  gong: 'Gong',
  zendesk: 'Zendesk',
  web: 'Web',
  workflows: 'Workflows',
  linear: 'Linear',
  asana: 'Asana',
};

/** Get human-readable name for a datasource */
export function getSourceName(source: string | undefined): string {
  if (!source) return 'Document';
  const key = source.toLowerCase().trim();
  return SOURCE_NAME_MAP[key] || source;
}

/** Get the brand color for a datasource */
export function getSourceColor(source: string | undefined): string {
  if (!source) return '#94A3B8';
  const key = source.toLowerCase().trim();
  return SOURCE_COLOR_MAP[key] || '#94A3B8';
}

// ─── Relative Time Formatter ─────────────────────────────────────────────────

export function formatRelativeTime(isoString: string | undefined): string {
  if (!isoString) return 'recently';
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} week${Math.floor(diffDays / 7) > 1 ? 's' : ''} ago`;
  return `${Math.floor(diffDays / 30)} month${Math.floor(diffDays / 30) > 1 ? 's' : ''} ago`;
}

// ─── Initials ────────────────────────────────────────────────────────────────

export function getInitials(name: string | undefined): string {
  if (!name) return '?';
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
