import type { DocumentListResult } from '@/lib/types/data-types';
import SourceLogo from '@/components/ui/SourceLogo';

interface Props {
  data: DocumentListResult;
}

export default function DocumentListRenderer({ data }: Props) {
  if (!data.documents.length) return null;

  return (
    <ul className="divide-y divide-border-subtle">
      {data.documents.map((doc) => (
          <li
            key={doc.id}
            className="flex items-start gap-3 py-3 last:pb-0 first:pt-0 cursor-pointer hover:bg-surface-tertiary/50 -mx-1 px-1 rounded-lg transition-colors"
          >
            {/* Source icon */}
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: `${doc.sourceColor}15` }}
            >
              <SourceLogo source={doc.source} />
            </div>

            <div className="min-w-0 flex-1">
              {doc.url && doc.url !== '#' ? (
                <a
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-heading hover:text-accent truncate block"
                  title={doc.name}
                >
                  {doc.name}
                </a>
              ) : (
                <p className="text-sm font-medium text-heading truncate" title={doc.name}>{doc.name}</p>
              )}
              <div className="flex items-center gap-2 mt-1">
                <span
                  className="text-[11px] font-medium"
                  style={{ color: doc.sourceColor }}
                >
                  {doc.source}
                </span>
                <span className="text-faint">&middot;</span>
                <span className="text-[11px] text-faint">Updated {doc.updatedAt}</span>
              </div>
            </div>
          </li>
      ))}
    </ul>
  );
}
