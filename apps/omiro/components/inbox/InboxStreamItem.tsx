import { Link } from 'expo-router';
import { memo, useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  Extrapolation,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type WithTimingConfig,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { useTimerSlot } from '~/hooks/use-timer-slot';
import { useChatArchive } from '~/services/chat/use-chat-archive';
import { formatRelativeAge } from '~/services/date/format-relative-age';
import { nativeMotionSprings, nativeMotionTiming } from '~/services/motion/native-motion';
import { useNoteDelete } from '~/services/notes/use-note-delete';
import t from '~/translations';

import type { InboxStreamItemData } from './InboxStreamItem.types';
import { fadeAmount, mixColor, noteRowType } from './note-row-tone';
import { stripPreviewMarkdown } from './strip-preview-markdown';

interface InboxStreamItemProps {
  isNew?: boolean;
  item: InboxStreamItemData;
  // Where a note sits in the All notes list, 0 first. Sets its size and how faded its ink is.
  position?: number;
}

// Width of the revealed swipe action button, and how far past it a fast/far
// swipe must travel to auto-commit without a second tap (iOS Mail-style).
const ACTION_WIDTH = 88;
const COMMIT_DISTANCE = 160;
const COMMIT_VELOCITY = 900;
const REVEAL_VELOCITY = 500;

// How far the row continues off-screen once the action is committed, so the
// swipe motion and the row's removal read as one continuous gesture rather
// than a drag followed by a separate exit animation.
const EXIT_FLY_DISTANCE = 400;

const EXIT_COMMIT_DELAY_MS = nativeMotionTiming.exit.duration + 10;

// How rounded the row's trailing corners get, and how dark the scrim over
// the icon+title gets, once the swipe has traveled the full reveal width --
// both interpolate directly off `dragX`, so closing the swipe (dragX
// animating back to 0 or snapping there when the gesture is abandoned)
// reverses them for free instead of needing a separate close animation.
const SWIPE_CORNER_RADIUS = 16;
const SWIPE_DARKEN_OPACITY = 0.18;

// The colored, tappable circle inside the swipe action -- deliberately
// smaller than ACTION_WIDTH so it floats with margin, Apple Mail-style,
// instead of filling the whole revealed strip edge to edge.
const ACTION_PILL_SIZE = 25;
const ACTION_PILL_RADIUS = 4;

// iOS drops a new Alert.alert presented synchronously from inside another
// alert's button onPress -- the second alert races the first alert's dismiss
// animation and intermittently never appears (observed repeatedly in the
// Maestro delete flow: swipe a row, tap Delete, and the "Delete note"
// confirmation is sometimes missing entirely). Defer the confirmation until
// the dismissal has settled. Long enough to clear the ~300ms dismiss
// animation, short enough to feel immediate.
const ALERT_CONFIRM_DEFER_MS = 350;

const TITLE_LINE_HEIGHT = 22;

// A full-width row sinks less than a button: the same travel in points.
const PRESS_SCALE_ROW = 0.98;

function instantOr(config: WithTimingConfig, reducedMotion: boolean): WithTimingConfig {
  'worklet';
  return reducedMotion ? { duration: 0 } : config;
}

export const InboxStreamItem = memo(({ isNew = false, item, position }: InboxStreamItemProps) => {
  const reducedMotion = useReducedMotion();
  const titleText = cleanText(item.title);
  const previewText = cleanText(item.preview ? stripPreviewMarkdown(item.preview) : item.preview);
  const primaryText = titleText ?? previewText ?? t.inbox.item.untitled;
  const isChat = item.kind === 'chat';
  const {
    background,
    destructive,
    destructiveForeground,
    foreground,
    mutedForeground,
    primary,
    primaryForeground,
  } = useAppTheme().colors;
  const noteType = !isChat && position !== undefined ? noteRowType(position) : null;
  const noteInk = noteType
    ? mixColor(foreground, mutedForeground, fadeAmount(position ?? 0))
    : foreground;
  const styles = useStyles((theme) => ({
    // Opaque ground -- without a real background here the row is transparent
    // everywhere except glyph pixels, so the revealed archive/delete panel
    // (which fades in by opacity alone, not by how far the row has slid)
    // bleeds straight through the row the instant a swipe starts. One Thing:
    // flat on the page ground, hairline under each row, no card and no tile.
    row: {
      backgroundColor: theme.colors.background,
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: 14,
      // 16pt wrapper margin + 4pt here = text aligned with the 20pt header,
      // and the left gutter stays clear for the drawer's edge pull — a
      // full-bleed row's swipe gesture claims the edge touch first.
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.lg,
    },
    body: { flex: 1, gap: 2, justifyContent: 'center', minHeight: 44, minWidth: 0 },
    preview: {
      color: theme.colors.mutedForeground,
      fontFamily: fontFamilies.sans,
      fontSize: 14,
      lineHeight: 19,
    },
    meta: {
      color: theme.colors.mutedForeground,
      fontFamily: fontFamilies.sans,
      fontSize: 12,
      fontWeight: '600',
    },
    wrapper: {
      marginHorizontal: theme.spacing.xl,
      overflow: 'hidden',
      position: 'relative',
    },
    // Clips the row's square-cornered background to `dragStyle`'s animated
    // trailing radius, so the peel-back effect actually shows rounded
    // corners instead of a rounded box with a square panel still visible
    // inside it.
    dragSurface: { overflow: 'hidden' },
    swipeScrim: { backgroundColor: theme.colors.overlayScrim },
    // Apple Mail/Reminders style: the revealed strip is a neutral backdrop,
    // not the action's own color -- the color lives on the pill itself,
    // which floats with margin on all sides instead of filling the strip.
    actionPanel: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      width: ACTION_WIDTH,
      //   backgroundColor: theme.colors.muted,
      background: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionButton: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing.xs,
    },
    actionPill: {
      width: ACTION_PILL_SIZE,
      height: ACTION_PILL_SIZE,
      borderRadius: ACTION_PILL_RADIUS,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionLabel: { ...theme.textVariants.caption1, color: theme.colors.mutedForeground },
    title: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.sans,
      fontSize: 17,
      fontWeight: '500',
      lineHeight: TITLE_LINE_HEIGHT,
    },
    // The All notes page is set like a contents page: serif titles, no rules, room to breathe.
    noteRow: { borderBottomWidth: 0, paddingVertical: 11 },
  }));

  const leaving = useSharedValue(1);
  const pressed = useSharedValue(0);
  const dragX = useSharedValue(0);
  const startOffset = useSharedValue(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const exitTimer = useTimerSlot();
  const alertTimer = useTimerSlot();

  const { mutate: deleteNote, isPending: isDeletingNote } = useNoteDelete({
    noteId: item.entityId,
  });
  const { mutate: archiveChat, isPending: isArchivingChat } = useChatArchive({
    chatId: item.entityId,
  });
  const isPending = isDeletingNote || isArchivingChat;

  // A different item can land in this recycled row (FlashList reuses cells),
  // so any leftover reveal offset from the previous occupant must not show.
  useEffect(() => {
    dragX.set(0);
  }, [dragX, item.id]);

  const closeSwipe = useCallback(() => {
    dragX.set(withTiming(0, instantOr(nativeMotionTiming.enter, reducedMotion)));
  }, [dragX, reducedMotion]);

  // Plays the exit while the row is still mounted, then commits the mutation
  // (whose optimistic cache removal unmounts the now-invisible row).
  const beginExit = useCallback(
    (commit: () => void) => {
      setIsLeaving(true);
      leaving.set(withTiming(0, nativeMotionTiming.exit));
      exitTimer.schedule(commit, EXIT_COMMIT_DELAY_MS);
    },
    [exitTimer, leaving],
  );

  // Mutation failed and the cache rolled back, so the row is still in the
  // list -- fade and slide it back in instead of leaving it stuck invisible.
  const cancelExit = useCallback(() => {
    exitTimer.clear();
    leaving.set(withTiming(1, nativeMotionTiming.enter));
    closeSwipe();
    setIsLeaving(false);
  }, [closeSwipe, exitTimer, leaving]);

  const leavingStyle = useAnimatedStyle(() => ({
    opacity: leaving.value,
    transform: [{ scale: reducedMotion ? 1 : 1 - pressed.value * (1 - PRESS_SCALE_ROW) }],
  }));
  const dragStyle = useAnimatedStyle(() => {
    const radius = interpolate(
      dragX.value,
      [-ACTION_WIDTH, 0],
      [SWIPE_CORNER_RADIUS, 0],
      Extrapolation.CLAMP,
    );
    return {
      borderBottomRightRadius: radius,
      borderTopRightRadius: radius,
      transform: [{ translateX: dragX.value }],
    };
  });
  const swipeScrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      dragX.value,
      [-ACTION_WIDTH, 0],
      [SWIPE_DARKEN_OPACITY, 0],
      Extrapolation.CLAMP,
    ),
  }));
  const actionPanelStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.abs(dragX.value) / ACTION_WIDTH),
  }));

  // Only rows that arrived after the first paint slide in; historical rows,
  // pagination appends, and filter switches mount static.
  //
  // Deliberately no `layout` animation here: FlashList recycles cells and
  // repositions them as you scroll, and a Reanimated layout animation treats
  // each reposition as a layout change to animate -- so the row's text visibly
  // slides from its previous occupant's position to the new one, reading as a
  // flash of overlapping titles. Removal gaps close instantly instead.
  const entering = isNew
    ? reducedMotion
      ? FadeIn.duration(nativeMotionTiming.quick.duration)
      : FadeInDown.duration(nativeMotionTiming.quick.duration)
    : undefined;

  const handleDelete = useCallback(() => {
    alertTimer.schedule(() => {
      Alert.alert(t.inbox.item.deleteNote.title, t.inbox.item.deleteNote.message, [
        { text: t.inbox.item.deleteNote.cancel, style: 'cancel', onPress: closeSwipe },
        {
          text: t.inbox.item.deleteNote.confirm,
          style: 'destructive',
          onPress: () => {
            if (isLeaving) {
              return;
            }
            dragX.set(
              withTiming(-EXIT_FLY_DISTANCE, instantOr(nativeMotionTiming.exit, reducedMotion)),
            );
            beginExit(() => deleteNote(undefined, { onError: cancelExit }));
          },
        },
      ]);
    }, ALERT_CONFIRM_DEFER_MS);
  }, [alertTimer, beginExit, cancelExit, closeSwipe, deleteNote, dragX, isLeaving, reducedMotion]);

  const handleArchive = useCallback(() => {
    if (isLeaving || isPending) {
      return;
    }
    dragX.set(withTiming(-EXIT_FLY_DISTANCE, instantOr(nativeMotionTiming.exit, reducedMotion)));
    beginExit(() => archiveChat(undefined, { onError: cancelExit }));
  }, [archiveChat, beginExit, cancelExit, dragX, isLeaving, isPending, reducedMotion]);

  // The revealed action button and an over-swipe both commit the same way;
  // delete keeps its confirmation, archive is immediate (matching the prior
  // long-press menu's behavior).
  const commitAction = useCallback(() => {
    if (isPending || isLeaving) {
      return;
    }
    if (isChat) {
      handleArchive();
      return;
    }
    dragX.set(withTiming(-ACTION_WIDTH, instantOr(nativeMotionTiming.enter, reducedMotion)));
    handleDelete();
  }, [dragX, handleArchive, handleDelete, isChat, isLeaving, isPending, reducedMotion]);

  // The Link navigates; a tap on a row whose action is revealed only closes it.
  const onOpen = useCallback(
    (event: { preventDefault: () => void }) => {
      if (dragX.value !== 0) {
        event.preventDefault();
        closeSwipe();
      }
    },
    [closeSwipe, dragX],
  );

  const handleShare = useCallback(() => {
    void Share.share({ message: [titleText, previewText].filter(Boolean).join('\n\n') });
  }, [previewText, titleText]);

  const swipe = Gesture.Pan()
    .enabled(!isPending && !isLeaving)
    .activeOffsetX([-10, 10])
    .failOffsetY([-10, 10])
    .onStart(() => {
      'worklet';
      startOffset.set(dragX.value);
    })
    .onUpdate((event) => {
      'worklet';
      const next = startOffset.value + event.translationX;
      dragX.set(Math.min(0, Math.max(next, -ACTION_WIDTH * 1.3)));
    })
    .onEnd((event) => {
      'worklet';
      const shouldCommit = dragX.value <= -COMMIT_DISTANCE || event.velocityX <= -COMMIT_VELOCITY;
      if (shouldCommit) {
        scheduleOnRN(commitAction);
        return;
      }
      const shouldReveal = dragX.value <= -ACTION_WIDTH / 2 || event.velocityX <= -REVEAL_VELOCITY;
      dragX.set(
        withTiming(
          shouldReveal ? -ACTION_WIDTH : 0,
          instantOr(nativeMotionTiming.enter, reducedMotion),
        ),
      );
    });

  const handleAccessibilityAction = useCallback(() => {
    if (isChat) {
      handleArchive();
    } else {
      handleDelete();
    }
  }, [handleArchive, handleDelete, isChat]);

  return (
    <Reanimated.View entering={entering} testID={`inbox-item-${item.kind}`}>
      <Reanimated.View style={[leavingStyle, styles.wrapper]}>
        <Reanimated.View style={[styles.actionPanel, actionPanelStyle]}>
          <Pressable
            accessibilityLabel={isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu}
            accessibilityRole="button"
            onPress={commitAction}
            style={styles.actionButton}
            testID={`inbox-item-${isChat ? 'chat' : 'note'}-${isChat ? 'archive' : 'delete'}`}
          >
            <View style={[styles.actionPill, { backgroundColor: isChat ? primary : destructive }]}>
              <AppIcon
                name={isChat ? 'archivebox' : 'trash'}
                size={16}
                tintColor={isChat ? primaryForeground : destructiveForeground}
              />
            </View>
            <Text style={styles.actionLabel}>
              {isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu}
            </Text>
          </Pressable>
        </Reanimated.View>
        <GestureDetector gesture={swipe}>
          <Reanimated.View style={[styles.dragSurface, dragStyle]}>
            {/* Opens with the system zoom from the row; a long press peeks at the
                screen and offers the row's actions. */}
            <Link asChild href={item.route} onPress={onOpen}>
              <Link.Trigger withAppleZoom>
                <Pressable
                  accessibilityActions={[
                    {
                      name: isChat ? 'archive' : 'delete',
                      label: isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu,
                    },
                  ]}
                  accessibilityLabel={
                    isChat
                      ? [
                          primaryText,
                          titleText ? previewText : null,
                          formatRelativeAge(item.updatedAt),
                        ]
                          .filter(Boolean)
                          .join(', ')
                      : primaryText
                  }
                  accessibilityRole="button"
                  onAccessibilityAction={handleAccessibilityAction}
                  onPressIn={() => pressed.set(withSpring(1, nativeMotionSprings.snappy))}
                  onPressOut={() => pressed.set(withSpring(0, nativeMotionSprings.snappy))}
                  // A plain style: the Link's native trigger drops a style function.
                  style={noteType ? { ...styles.row, ...styles.noteRow } : styles.row}
                  testID={`inbox-item-${isChat ? 'chat' : 'note'}-open`}
                >
                  <View style={styles.body}>
                    <Text
                      ellipsizeMode="tail"
                      numberOfLines={noteType?.lines ?? 1}
                      style={
                        noteType
                          ? [
                              styles.title,
                              {
                                color: noteInk,
                                fontFamily: noteType.medium
                                  ? fontFamilies.serifMedium
                                  : fontFamilies.serif,
                                fontSize: noteType.fontSize,
                                fontWeight: '400',
                                letterSpacing: noteType.letterSpacing,
                                lineHeight: noteType.lineHeight,
                              },
                            ]
                          : styles.title
                      }
                    >
                      {primaryText}
                    </Text>
                    {isChat && titleText && previewText ? (
                      <Text ellipsizeMode="tail" numberOfLines={1} style={styles.preview}>
                        {previewText}
                      </Text>
                    ) : null}
                  </View>
                  {isChat ? (
                    <Text style={styles.meta}>
                      {formatRelativeAge(item.updatedAt).replace(' ago', '')}
                    </Text>
                  ) : null}
                </Pressable>
              </Link.Trigger>
              <Link.Preview style={{ backgroundColor: background }} />
              <Link.Menu>
                <Link.MenuAction icon="square.and.arrow.up" onPress={handleShare}>
                  {t.inbox.item.share}
                </Link.MenuAction>
                <Link.MenuAction
                  destructive={!isChat}
                  icon={isChat ? 'archivebox' : 'trash'}
                  onPress={handleAccessibilityAction}
                >
                  {isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu}
                </Link.MenuAction>
              </Link.Menu>
            </Link>
            <Reanimated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.swipeScrim, swipeScrimStyle]}
            />
          </Reanimated.View>
        </GestureDetector>
      </Reanimated.View>
    </Reanimated.View>
  );
});
InboxStreamItem.displayName = 'InboxStreamItem';

function cleanText(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}
