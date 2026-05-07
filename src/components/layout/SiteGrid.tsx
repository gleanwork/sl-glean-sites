import { type ReactNode } from 'react';
import {
  ResponsiveGridLayout,
  useContainerWidth,
  verticalCompactor,
  type LayoutItem,
  type Layout,
  type ResponsiveLayouts,
} from 'react-grid-layout';
import { GRID_BREAKPOINTS, GRID_COLS, GRID_ROW_HEIGHT, GRID_MARGIN } from '@/lib/constants';
import 'react-grid-layout/css/styles.css';

interface Props {
  layouts: LayoutItem[];
  onLayoutChange: (layout: LayoutItem[]) => void;
  isEditable?: boolean;
  children: ReactNode;
}

export default function SiteGrid({ layouts, onLayoutChange, isEditable = false, children }: Props) {
  const { width, containerRef } = useContainerWidth();

  const responsiveLayouts: ResponsiveLayouts = {
    lg: layouts,
    md: layouts.map(l => ({ ...l, w: Math.min(l.w, 8), x: Math.min(l.x, 8 - Math.min(l.w, 8)) })),
    sm: layouts.map(l => ({ ...l, w: 4, x: 0 })),
  };

  return (
    <div ref={containerRef}>
      <ResponsiveGridLayout
        className="react-grid-layout"
        width={width}
        layouts={responsiveLayouts}
        breakpoints={GRID_BREAKPOINTS}
        cols={GRID_COLS}
        rowHeight={GRID_ROW_HEIGHT}
        margin={GRID_MARGIN}
        compactor={verticalCompactor}
        onLayoutChange={(layout: Layout) => onLayoutChange([...layout])}
        dragConfig={{
          enabled: isEditable,
          handle: '.element-card-header',
        }}
        resizeConfig={{
          enabled: isEditable,
        }}
      >
        {children}
      </ResponsiveGridLayout>
    </div>
  );
}
