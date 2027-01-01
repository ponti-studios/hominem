import { memo, useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { savedLabel } from '../../domain/memory';
import { highlight } from '../../domain/river';
import { type RiverFact } from '../../hooks/useMemoryRiver';
import { NativeMemory } from '../../platform/NativeMemory';
import { CheckIcon } from '../primitives/icons';
import { useThamesTheme } from '../primitives/theme';
import { useStyles } from '../primitives/useStyles';
import { clamp } from './RiverList';
import { REVEAL_W, SWIPE_ALL, SWIPE_OUT_MS, SWIPE_SNAP_MS, makeStyles } from './riverStyles';

export const TrashIcon = ({ color }: { color: string }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

type RowProps = {
  fact: RiverFact | undefined;
  first: boolean;
  last: boolean;
  open: boolean;
  /** Choosing facts to delete: a tap toggles the row and there is no swipe. */
  selecting: boolean;
  selected: boolean;
  /** The Delete action is showing behind the row. */
  revealed: boolean;
  query: string;
  still: boolean;
  onPress: () => void;
  onLongPress: (fact: RiverFact) => void;
  onToggle: (fact: RiverFact) => void;
  onReveal: (shown: boolean) => void;
  onDelete: (fact: RiverFact) => void;
  onMeasured: (height: number) => void;
};

/**
 * One fact. Closed it is two lines; tapped it opens in place to show the whole fact. Swipe it left
 * to Delete, or hold it to start choosing several.
 */
export const FactRow = memo(function FactRow({
  fact,
  first,
  last,
  open,
  selecting,
  selected,
  revealed,
  query,
  still,
  onPress,
  onLongPress,
  onToggle,
  onReveal,
  onDelete,
  onMeasured,
}: RowProps) {
  const styles = useStyles(makeStyles);
  const { colors } = useThamesTheme();
  const { width } = useWindowDimensions();
  const [leave] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  // Once the row has gone the Delete action goes with it, so it is not left behind while the list closes the gap.
  const [awayId, setAwayId] = useState<string | null>(null);
  const factId = fact?.id;
  const away = awayId !== null && awayId === factId;
  // The list keys rows by position, so after a delete the next fact moves into this same row, and
  // an Undo puts one back: the swipe-out (and `away`, which is tied to the fact it was for) must
  // not carry over to whichever fact the row shows next.
  useEffect(() => {
    leave.setValue(0);
    drag.setValue(0);
  }, [factId, leave, drag]);
  // The row swipes out first; the list closes the gap once the delete is on its way.
  const swipeOut = (target: RiverFact) => {
    if (still) {
      onDelete(target);
      return;
    }
    Animated.timing(leave, { toValue: 1, duration: SWIPE_OUT_MS, useNativeDriver: true }).start(
      () => {
        setAwayId(target.id);
        onDelete(target);
      },
    );
  };
  // The Delete action closes again when another row's is opened or the list is moved.
  useEffect(() => {
    if (!revealed)
      Animated.timing(drag, {
        toValue: 0,
        duration: still ? 0 : SWIPE_SNAP_MS,
        useNativeDriver: true,
      }).start();
  }, [revealed, drag, still]);
  // The swipe reads the latest props through a ref, as the rail's responder does.
  const live = useRef({ fact, revealed, still, width, locked: false });
  live.current = { fact, revealed, still, width, locked: selecting || open };
  const origin = useRef(0);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        !live.current.locked &&
        Math.abs(gesture.dx) > 10 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        origin.current = live.current.revealed ? -REVEAL_W : 0;
      },
      onPanResponderMove: (_event, gesture) =>
        drag.setValue(clamp(origin.current + gesture.dx, -live.current.width, 0)),
      onPanResponderRelease: (_event, gesture) => {
        const x = origin.current + gesture.dx;
        const gone = live.current.fact;
        if (gone && (x < -live.current.width * SWIPE_ALL || gesture.vx < -1.2)) {
          NativeMemory().haptic('soft');
          Animated.timing(drag, {
            toValue: -live.current.width,
            duration: live.current.still ? 0 : SWIPE_OUT_MS,
            useNativeDriver: true,
          }).start(() => {
            setAwayId(gone.id);
            onDeleteRef.current(gone);
          });
          return;
        }
        const show = x < -REVEAL_W / 2;
        Animated.timing(drag, {
          toValue: show ? -REVEAL_W : 0,
          duration: live.current.still ? 0 : SWIPE_SNAP_MS,
          useNativeDriver: true,
        }).start();
        if (show !== live.current.revealed) onRevealRef.current(show);
      },
      onPanResponderTerminate: () => {
        Animated.timing(drag, {
          toValue: 0,
          duration: SWIPE_SNAP_MS,
          useNativeDriver: true,
        }).start();
        onRevealRef.current(false);
      },
    }),
  ).current;
  const onDeleteRef = useRef(onDelete);
  onDeleteRef.current = onDelete;
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;

  const motion = {
    opacity: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [{ translateX: leave.interpolate({ inputRange: [0, 1], outputRange: [0, -80] }) }],
  };
  const shape = [styles.row, first && styles.rowFirst, last && styles.rowLast];
  if (!fact) {
    return (
      <View style={[...shape, styles.skeletonRow]}>
        <View style={styles.skeleton} />
      </View>
    );
  }
  const pieces = highlight(fact.content, query);
  const text = pieces.map((piece, n) =>
    piece.hit ? (
      <Text key={n} style={styles.hit}>
        {piece.text}
      </Text>
    ) : (
      piece.text
    ),
  );
  const onLayout = (event: LayoutChangeEvent) => onMeasured(event.nativeEvent.layout.height);
  const actions = [{ name: 'delete', label: 'Delete' }];
  const onAction = (event: { nativeEvent: { actionName: string } }) => {
    if (event.nativeEvent.actionName === 'delete') swipeOut(fact);
  };
  if (open) {
    return (
      <Animated.View style={motion}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fact.content}
          accessibilityHint="Closes the fact."
          accessibilityActions={actions}
          onAccessibilityAction={onAction}
          onLayout={onLayout}
          onPress={onPress}
          style={[...shape, styles.rowOpen]}
        >
          <Text style={[styles.factText, styles.factTextOpen]}>{text}</Text>
          <Text style={styles.openSaved}>{savedLabel(fact.createdAt)}</Text>
        </Pressable>
      </Animated.View>
    );
  }
  if (selecting) {
    return (
      <Animated.View style={motion}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={fact.content}
          accessibilityState={{ checked: selected }}
          onPress={() => onToggle(fact)}
          style={[
            ...shape,
            styles.rowSelect,
            selected && styles.rowSelected,
            !last && styles.rowLine,
          ]}
        >
          <View style={[styles.dot, selected && styles.dotOn]}>
            {selected ? <CheckIcon size={13} color={colors.background} /> : null}
          </View>
          <View style={styles.selectText}>
            <Text numberOfLines={2} style={styles.factText}>
              {text}
            </Text>
            <Text style={styles.factSaved}>{savedLabel(fact.createdAt)}</Text>
          </View>
        </Pressable>
      </Animated.View>
    );
  }
  return (
    <Animated.View style={motion}>
      <View style={[styles.swipe, first && styles.swipeFirst, last && styles.swipeLast]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete: ${fact.content}`}
          onPress={() => swipeOut(fact)}
          style={[styles.swipeAction, away && styles.swipeAway]}
        >
          <TrashIcon color={colors['text-destructive']} />
          <Text style={styles.swipeActionText}>Delete</Text>
        </Pressable>
        <Animated.View style={{ transform: [{ translateX: drag }] }} {...pan.panHandlers}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fact.content}
            accessibilityHint="Opens the fact. Hold to choose several."
            accessibilityActions={actions}
            onAccessibilityAction={onAction}
            delayLongPress={350}
            onLongPress={() => onLongPress(fact)}
            onPress={revealed ? () => onReveal(false) : onPress}
            style={[...shape, styles.rowInSwipe, !last && styles.rowLine]}
          >
            <Text numberOfLines={2} style={styles.factText}>
              {text}
            </Text>
            <Text style={styles.factSaved}>{savedLabel(fact.createdAt)}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Animated.View>
  );
});
