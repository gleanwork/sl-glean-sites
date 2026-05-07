import { ExternalLink } from 'lucide-react';
import type { ListResult } from '@/lib/types/data-types';

interface Props {
  data: ListResult;
  variant: 'numbered' | 'bulleted';
}

function ListMarker({ variant, index }: { variant: Props['variant']; index: number }) {
  if (variant === 'numbered') {
    return (
      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-accent/10 text-accent text-xs font-medium flex items-center justify-center mt-0.5">
        {index + 1}
      </span>
    );
  }
  return <span className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-accent mt-2" />;
}

export default function ListRenderer({ data, variant }: Props) {
  if (!data.items.length) return null;

  const Tag = variant === 'numbered' ? 'ol' : 'ul';

  return (
    <Tag className="divide-y divide-border-subtle">
        {data.items.map((item, i) => (
          <li key={i} className="flex gap-3 py-2.5 first:pt-0 last:pb-0 rounded-lg transition-colors hover:bg-surface-tertiary/40 px-1.5 -mx-1.5">
            <ListMarker variant={variant} index={i} />
            <div className="min-w-0 flex-1">
              {item.url ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-accent hover:text-accent-hover hover:underline leading-relaxed transition-colors inline-flex items-center gap-1"
                >
                  <span>{item.text}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-50" />
                </a>
              ) : (
                <p className="text-sm text-heading leading-relaxed">{item.text}</p>
              )}
              {item.subtext && (
                <p className="text-xs text-muted mt-0.5 leading-relaxed">{item.subtext}</p>
              )}
            </div>
          </li>
        ))}
    </Tag>
  );
}
