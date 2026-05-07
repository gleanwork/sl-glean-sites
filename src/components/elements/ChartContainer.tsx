import { useRef, useState, useEffect, cloneElement, type ReactElement } from 'react';

interface Props {
  height?: number;
  children: ReactElement;
}

/**
 * Measures the container and passes explicit width/height to the Recharts
 * chart component, bypassing ResponsiveContainer entirely.
 *
 * This avoids the "width(-1) height(-1)" warning that ResponsiveContainer
 * fires on its first render when the grid cell hasn't laid out yet.
 */
export default function ChartContainer({ height = 250, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect;
        if (w > 0 && h > 0) {
          setSize({ w: Math.floor(w), h: Math.floor(h) });
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} style={{ width: '100%', height }}>
      {size && cloneElement(children, { width: size.w, height: size.h } as Record<string, unknown>)}
    </div>
  );
}
