import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Modal,
  PanResponder,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { factsLabel, groupDigits } from '../../domain/memory';
import type { MemoryController } from '../../hooks/useMemory';
import { swallow } from '../../services/track';
import { BackButton } from '../primitives/BackButton';
import { useStyles } from '../primitives/useStyles';
import { RiverList } from './RiverList';
import { UndoToast } from './RiverParts';
import { BACK_SHARE, PUSH_MS, SWIPE_SNAP_MS, UNDO_MS, makeStyles } from './riverStyles';

/** The small count in the corner of the list. */
export function countLine(args: {
  count: number;
  matches: number;
  searching: boolean;
  syncing: boolean;
}): string {
  const { count, matches, searching, syncing } = args;
  if (searching) return `${groupDigits(matches)} of ${groupDigits(count)}`;
  if (syncing) return `${groupDigits(count)} so far`;
  return factsLabel(count);
}

/** What memory has kept: every fact, newest first, from this phone. */
export function MemoryFactsSheet({
  visible,
  memory,
  onClose,
}: {
  visible: boolean;
  memory: MemoryController;
  onClose: () => void;
}) {
  const styles = useStyles(makeStyles);
  const [removed, setRemoved] = useState<string[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forget = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setRemoved(null);
  }, []);
  const onRemoved = useCallback((ids: string[]) => {
    if (timer.current) clearTimeout(timer.current);
    setRemoved(ids);
    timer.current = setTimeout(() => setRemoved(null), UNDO_MS);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  // Opening Memory asks the server for what changed (the hook limits how often).
  const { refreshSoon } = memory;
  useEffect(() => {
    if (visible) refreshSoon();
  }, [visible, refreshSoon]);
  const { width } = useWindowDimensions();
  const slide = useRef(new Animated.Value(width)).current;
  const [still, setStill] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(swallow('MemoryRiver.4'));
  }, []);
  // The screen is pushed in from the right. Going back slides it out first, then closes.
  useEffect(() => {
    if (!visible) return;
    slide.setValue(width);
    Animated.timing(slide, {
      toValue: 0,
      duration: still ? 0 : PUSH_MS,
      useNativeDriver: true,
    }).start();
  }, [visible, slide, width, still]);
  // A message about this list (a delete that failed, a session that ran out) is not carried to the next visit.
  const close = () => {
    Animated.timing(slide, {
      toValue: width,
      duration: still ? 0 : PUSH_MS,
      useNativeDriver: true,
    }).start(() => {
      memory.clearProblem().catch(swallow('MemoryRiver.5'));
      forget();
      onClose();
    });
  };
  const live = useRef({ close, width });
  live.current = { close, width };
  // Dragging from the left edge moves the screen with the finger.
  const edge = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_event, gesture) => slide.setValue(Math.max(0, gesture.dx)),
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx > live.current.width * BACK_SHARE || gesture.vx > 0.5) live.current.close();
        else
          Animated.timing(slide, {
            toValue: 0,
            duration: SWIPE_SNAP_MS,
            useNativeDriver: true,
          }).start();
      },
      onPanResponderTerminate: () =>
        Animated.timing(slide, {
          toValue: 0,
          duration: SWIPE_SNAP_MS,
          useNativeDriver: true,
        }).start(),
    }),
  ).current;
  const dim = slide.interpolate({
    inputRange: [0, width],
    outputRange: [0.6, 0],
    extrapolate: 'clamp',
  });
  const dimStyle = { opacity: dim };
  const slideStyle = { transform: [{ translateX: slide }] };
  return (
    // Transparent, so Settings shows beside the screen while it slides.
    <Modal visible={visible} animationType="none" transparent onRequestClose={close}>
      <Animated.View pointerEvents="none" style={[styles.dim, dimStyle]} />
      <Animated.View style={[styles.screen, slideStyle]}>
        <View style={styles.header}>
          <View style={styles.headerBack}>
            <BackButton to="Settings" onPress={close} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            Memory
          </Text>
        </View>
        {visible ? <RiverList memory={memory} onRemoved={onRemoved} /> : null}
        {removed ? (
          <UndoToast
            count={removed.length}
            onUndo={() => {
              removed
                .reduce(
                  (done, id) => done.then(() => memory.undoRemove(id)),
                  Promise.resolve<unknown>(undefined),
                )
                .catch(swallow('MemoryRiver.6'));
              forget();
            }}
          />
        ) : null}
        <View style={styles.edge} {...edge.panHandlers} />
      </Animated.View>
    </Modal>
  );
}
