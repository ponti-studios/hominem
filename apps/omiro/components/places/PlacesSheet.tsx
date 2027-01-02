import { BottomSheet, Group, Host, RNHostView } from '@expo/ui/swift-ui';
import {
  ignoreSafeArea,
  interactiveDismissDisabled,
  presentationBackgroundInteraction,
  presentationDetents,
  presentationDragIndicator,
  type PresentationDetent,
} from '@expo/ui/swift-ui/modifiers';
import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useStyles } from '~/components/theme';

export type SheetStop = 'peek' | 'half' | 'full';

const PEEK_HEIGHT = 76;
// The system floats a short sheet this far above the bottom edge.
const PEEK_FLOAT = 28;
const HALF_FRACTION = 0.46;

const DETENTS = {
  peek: { height: PEEK_HEIGHT },
  half: { fraction: HALF_FRACTION },
  full: 'large',
} satisfies Record<SheetStop, PresentationDetent>;

function stopFor(detent: PresentationDetent): SheetStop {
  if (detent === 'large') {
    return 'full';
  }
  return typeof detent === 'object' && 'height' in detent ? 'peek' : 'half';
}

/** How much of the map the sheet hides. A full sheet hides it all, so the map keeps its half inset. */
export function useSheetInset(stop: SheetStop) {
  const { height } = useWindowDimensions();
  return stop === 'peek' ? PEEK_HEIGHT + PEEK_FLOAT : height * HALF_FRACTION;
}

/** The system sheet, always up, with the map behind it live until the sheet is full height. */
export function PlacesSheet({
  children,
  onStopChange,
  stop,
  visible,
}: {
  children: ReactNode;
  onStopChange: (stop: SheetStop) => void;
  stop: SheetStop;
  visible: boolean;
}) {
  const { width } = useWindowDimensions();
  const styles = useStyles(() => ({
    host: { position: 'absolute', width },
    // A zero basis fills the detent instead of growing to the scroll content's full height.
    content: { flexGrow: 1, height: 0, paddingTop: 18 },
    fill: { flex: 1 },
  }));
  return (
    <Host pointerEvents="none" style={styles.host}>
      <BottomSheet isPresented={visible} onIsPresentedChange={() => {}}>
        <Group
          modifiers={[
            presentationDetents([DETENTS.peek, DETENTS.half, DETENTS.full], {
              selection: DETENTS[stop],
              onSelectionChange: (detent) => onStopChange(stopFor(detent)),
            }),
            presentationDragIndicator('visible'),
            presentationBackgroundInteraction({
              type: 'enabledUpThrough',
              detent: DETENTS.half,
            }),
            interactiveDismissDisabled(),
            ignoreSafeArea({ regions: 'all', edges: 'bottom' }),
          ]}
        >
          <RNHostView>
            <View style={styles.content}>
              <GestureHandlerRootView style={styles.fill}>{children}</GestureHandlerRootView>
            </View>
          </RNHostView>
        </Group>
      </BottomSheet>
    </Host>
  );
}
