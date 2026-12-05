// The kit dock's measurements, so screens can lay out around it.
export const DOCK_ITEM_SIZE = 44;
// A 44pt item inside 6pt of padding and a 1pt border.
const DOCK_HEIGHT = DOCK_ITEM_SIZE + 14;
// The kit adds this much under the dock on top of `bottomInset`.
const DOCK_MARGIN = 16;
// Breathing room between a screen's content and the dock.
const DOCK_GAP = 8;

export function getDockMetrics(safeAreaBottom: number) {
  // Rest the dock on the home indicator's inset, or the margin where there is none.
  const bottomInset = Math.max(0, safeAreaBottom - DOCK_MARGIN);
  const bottom = DOCK_MARGIN + bottomInset;
  return {
    bottomInset,
    height: bottom + DOCK_HEIGHT + DOCK_GAP,
  };
}
