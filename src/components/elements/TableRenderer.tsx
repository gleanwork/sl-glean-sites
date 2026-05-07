import type { TableResult } from '@/lib/types/data-types';

interface Props {
  data: TableResult;
}

// Regex patterns for URL detection
const MARKDOWN_LINK_RE = /\[([^\]]+)\]\(([^)]+)\)/g;
const BARE_URL_RE = /(https?:\/\/[^\s<>)"',]+)/g;

/**
 * Renders a table cell value, converting markdown links and bare URLs into
 * clickable hyperlinks while preserving surrounding text.
 */
function renderCellContent(cell: string): React.ReactNode {
  // Check for markdown-style links first: [text](url)
  if (MARKDOWN_LINK_RE.test(cell)) {
    MARKDOWN_LINK_RE.lastIndex = 0; // reset regex state
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = MARKDOWN_LINK_RE.exec(cell)) !== null) {
      // Text before the match
      if (match.index > lastIndex) {
        parts.push(renderBareUrls(cell.slice(lastIndex, match.index), `pre-${match.index}`));
      }
      parts.push(
        <a
          key={`md-${match.index}`}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:text-accent-hover hover:underline transition-colors"
        >
          {match[1]}
        </a>,
      );
      lastIndex = match.index + match[0].length;
    }

    // Remaining text after last match
    if (lastIndex < cell.length) {
      parts.push(renderBareUrls(cell.slice(lastIndex), `post-${lastIndex}`));
    }

    return <>{parts}</>;
  }

  // Fall back to bare URL detection
  return renderBareUrls(cell, 'cell');
}

/** Render bare https:// URLs as clickable links */
function renderBareUrls(text: string, keyPrefix: string): React.ReactNode {
  if (!BARE_URL_RE.test(text)) {
    BARE_URL_RE.lastIndex = 0;
    return text;
  }
  BARE_URL_RE.lastIndex = 0;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = BARE_URL_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const url = match[1];
    // Display a shortened version: hostname + truncated path
    let displayText = url;
    try {
      const u = new URL(url);
      displayText = u.hostname + (u.pathname.length > 1 ? u.pathname.slice(0, 24) + (u.pathname.length > 24 ? '…' : '') : '');
    } catch {
      // keep full url as display
    }
    parts.push(
      <a
        key={`${keyPrefix}-url-${match.index}`}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-accent hover:text-accent-hover hover:underline transition-colors"
      >
        {displayText}
      </a>,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return <>{parts}</>;
}

export default function TableRenderer({ data }: Props) {
  if (!data.columns.length && !data.rows.length) return null;

  return (
    <div className="overflow-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-surface-tertiary">
              {data.columns.map((col, i) => (
                <th key={i} className="text-left py-2 px-3 text-xs font-medium text-muted uppercase tracking-wider border-b border-border">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, ri) => (
              <tr key={ri} className="border-b border-border-subtle last:border-0 hover:bg-surface-tertiary/50 transition-colors">
                {row.map((cell, ci) => (
                  <td key={ci} className="py-2 px-3 text-body">
                    {renderCellContent(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
    </div>
  );
}
