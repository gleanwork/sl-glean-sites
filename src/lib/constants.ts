/** Shared chart color palette used across all chart/graph renderers. */
export const CHART_COLORS = [
  "#343CED",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
] as const;

/** Extended palette including a neutral for tiled lists. */
export const CHART_COLORS_EXTENDED = [
  ...CHART_COLORS,
  "#94A3B8",
] as const;

/** react-grid-layout breakpoints and column counts. */
export const GRID_BREAKPOINTS = { lg: 1200, md: 768, sm: 0 } as const;
export const GRID_COLS = { lg: 12, md: 8, sm: 4 } as const;
export const GRID_ROW_HEIGHT = 80;
export const GRID_MARGIN: [number, number] = [16, 16];

/** Glean OAuth callback path — shared between router and OAuth module. */
export const GLEAN_CALLBACK_PATH = "/glean-callback";
