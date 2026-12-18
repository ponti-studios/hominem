import { lazy } from 'react';

/**
 * Recharts is heavy and only needed once a chart mounts, so its pieces load on demand. Each
 * wrapper resolves to the matching library export from one shared dynamic import.
 */
export const LazyResponsiveContainer = lazy(() =>
  import('recharts').then((module) => ({ default: module.ResponsiveContainer })),
);

export const LazyComposedChart = lazy(() =>
  import('recharts').then((module) => ({ default: module.ComposedChart })),
);

export const LazyCartesianGrid = lazy(() =>
  import('recharts').then((module) => ({ default: module.CartesianGrid })),
);

export const LazyXAxis = lazy(() =>
  import('recharts').then((module) => ({ default: module.XAxis })),
);

export const LazyYAxis = lazy(() =>
  import('recharts').then((module) => ({ default: module.YAxis })),
);

export const LazyTooltip = lazy(() =>
  import('recharts').then((module) => ({ default: module.Tooltip })),
);

export const LazyArea = lazy(() => import('recharts').then((module) => ({ default: module.Area })));

export const LazyBar = lazy(() => import('recharts').then((module) => ({ default: module.Bar })));

export const LazyLine = lazy(() => import('recharts').then((module) => ({ default: module.Line })));
