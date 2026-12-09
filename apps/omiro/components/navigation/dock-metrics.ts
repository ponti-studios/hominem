// The flush bottom bar's measurements, so screens can lay out around it.
export const DOCK_ITEM_SIZE = 44;
// The bar itself; the safe-area inset sits under it, inside the bar's ground.
export const DOCK_BAR_HEIGHT = 64;
// Breathing room between a screen's content and the bar.
const DOCK_GAP = 8;

export function getDockMetrics(safeAreaBottom: number) {
  return {
    bottomInset: safeAreaBottom,
    height: DOCK_BAR_HEIGHT + safeAreaBottom + DOCK_GAP,
  };
}
