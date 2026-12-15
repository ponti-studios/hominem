import { useSafeAreaInsets } from 'react-native-safe-area-context';

const BAR_PADDING_TOP = 4;
const BAR_PADDING_BOTTOM = 8;
const BUTTON_SIZE = 48;

// How tall the screen's top bar is, so content that runs under it can pad itself clear of it.
export function useFloatingHeaderHeight() {
  const { top } = useSafeAreaInsets();
  return top + BAR_PADDING_TOP + BUTTON_SIZE + BAR_PADDING_BOTTOM;
}
