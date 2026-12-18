export const DOCK_KEYBOARD_GAP = 12;

export function getDockRestingInset({
  clearance,
  safeAreaBottom,
}: {
  clearance: number;
  safeAreaBottom: number;
}) {
  return safeAreaBottom + clearance;
}

export function getDockKeyboardOffset(restingInset: number) {
  return restingInset - DOCK_KEYBOARD_GAP;
}

export function getFloatingDockInset({
  keyboardHeight,
  restingInset,
}: {
  keyboardHeight: number;
  restingInset: number;
}) {
  return Math.max(0, keyboardHeight - getDockKeyboardOffset(restingInset));
}
