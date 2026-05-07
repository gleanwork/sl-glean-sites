import type { TiledListResult } from '@/lib/types/data-types';
import { CHART_COLORS_EXTENDED } from '@/lib/constants';

interface Props {
  data: TiledListResult;
}

export default function TiledListRenderer({ data }: Props) {
  const count = data.tiles.length;
  const gridCols = count <= 2 ? 'grid-cols-1 sm:grid-cols-2'
    : count <= 4 ? 'grid-cols-2'
    : 'grid-cols-2 sm:grid-cols-3';

  return (
    <div className={`grid ${gridCols} gap-2`}>
        {data.tiles.map((tile, i) => {
          const color = tile.color || CHART_COLORS_EXTENDED[i % CHART_COLORS_EXTENDED.length];
          const Wrapper = tile.url ? 'a' : 'div';
          const linkProps = tile.url
            ? { href: tile.url, target: '_blank' as const, rel: 'noopener noreferrer' }
            : {};
          return (
            <Wrapper
              key={i}
              {...linkProps}
              className={`group/tile p-3 rounded-lg bg-surface border border-border-subtle transition-all block hover:shadow-md hover:-translate-y-0.5 hover:border-border ${
                tile.url ? 'cursor-pointer hover:border-accent/30' : ''
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                <p className="text-xs font-medium text-heading truncate" title={tile.label}>{tile.label}</p>
              </div>
              <p
                className="text-sm text-body font-semibold truncate"
                title={tile.value}
              >
                {tile.value}
              </p>
              {tile.description && (
                <p
                  className="text-[11px] text-muted mt-1 line-clamp-2 leading-snug"
                  title={tile.description}
                >
                  {tile.description}
                </p>
              )}
            </Wrapper>
          );
        })}
    </div>
  );
}
