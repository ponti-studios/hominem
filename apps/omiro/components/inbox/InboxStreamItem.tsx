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
import { stripPreviewMarkdown } from './strip-preview-markdown';

interface InboxStreamItemProps {
  isNew?: boolean;
  item: InboxStreamItemData;
  number?: number;
}

const ACTION_WIDTH = 88;
const COMMIT_DISTANCE = 160;
const COMMIT_VELOCITY = 900;
const REVEAL_VELOCITY = 500;
const EXIT_FLY_DISTANCE = 400;
const EXIT_COMMIT_DELAY_MS = nativeMotionTiming.exit.duration + 10;
const SWIPE_CORNER_RADIUS = 16;
const SWIPE_DARKEN_OPACITY = 0.18;
const ACTION_PILL_SIZE = 25;
const ACTION_PILL_RADIUS = 4;
// iOS drops an Alert presented synchronously from another alert's button; defer until dismissal settles.
const ALERT_CONFIRM_DEFER_MS = 350;
const TITLE_LINE_HEIGHT = 22;
const PRESS_SCALE_ROW = 0.98;

function instantOr(config: WithTimingConfig, reducedMotion: boolean): WithTimingConfig {
  'worklet';
  return reducedMotion ? { duration: 0 } : config;
}

function cleanText(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function shouldCommitSwipe(dragX: number, velocityX: number) {
  return dragX <= -COMMIT_DISTANCE || velocityX <= -COMMIT_VELOCITY;
}

function shouldRevealSwipe(dragX: number, velocityX: number) {
  return dragX <= -ACTION_WIDTH / 2 || velocityX <= -REVEAL_VELOCITY;
}

function nextDragOffset(startOffset: number, translationX: number) {
  return Math.min(0, Math.max(startOffset + translationX, -ACTION_WIDTH * 1.3));
}

function useInboxStreamItemStyles() {
  return useStyles((theme) => ({
    row: {
      backgroundColor: theme.colors.background,
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: 14,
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
    dragSurface: { overflow: 'hidden' },
    swipeScrim: { backgroundColor: theme.colors.overlayScrim },
    actionPanel: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      width: ACTION_WIDTH,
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
    noteRow: { paddingVertical: 0 },
    noteBody: { minHeight: 52 },
    noteTitle: {
      ...theme.textVariants.title2,
      fontFamily: fontFamilies.serifMedium,
      fontWeight: '400',
    },
    noteNumber: {
      ...theme.textVariants.mono,
      alignSelf: 'center',
      color: theme.colors.primaryText,
      minWidth: 22,
    },
  }));
}

type ItemStyles = ReturnType<typeof useInboxStreamItemStyles>;

function InboxItemActionPanel({
  animatedStyle,
  commitAction,
  isChat,
  styles,
}: {
  animatedStyle: ReturnType<typeof useAnimatedStyle>;
  commitAction: () => void;
  isChat: boolean;
  styles: ItemStyles;
}) {
  const { destructive, destructiveForeground, primary, primaryForeground } = useAppTheme().colors;
  const label = isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu;
  const icon = isChat ? 'archivebox' : 'trash';
  return (
    <Reanimated.View style={[styles.actionPanel, animatedStyle]}>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={commitAction}
        style={styles.actionButton}
        testID={`inbox-item-${isChat ? 'chat' : 'note'}-${isChat ? 'archive' : 'delete'}`}
      >
        <View style={[styles.actionPill, { backgroundColor: isChat ? primary : destructive }]}>
          <AppIcon
            name={icon}
            size={16}
            tintColor={isChat ? primaryForeground : destructiveForeground}
          />
        </View>
        <Text style={styles.actionLabel}>{label}</Text>
      </Pressable>
    </Reanimated.View>
  );
}

function InboxItemMenu({
  background,
  isChat,
  onShare,
  onAccessibilityAction,
}: {
  background: string;
  isChat: boolean;
  onShare: () => void;
  onAccessibilityAction: () => void;
}) {
  return (
    <>
      <Link.Preview style={{ backgroundColor: background }} />
      <Link.Menu>
        <Link.MenuAction icon="square.and.arrow.up" onPress={onShare}>
          {t.inbox.item.share}
        </Link.MenuAction>
        <Link.MenuAction
          destructive={!isChat}
          icon={isChat ? 'archivebox' : 'trash'}
          onPress={onAccessibilityAction}
        >
          {isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu}
        </Link.MenuAction>
      </Link.Menu>
    </>
  );
}

function InboxItemText({
  isChat,
  number,
  previewText,
  primaryText,
  styles,
  titleText,
  updatedAt,
}: {
  isChat: boolean;
  number?: number;
  previewText: string | null;
  primaryText: string;
  styles: ItemStyles;
  titleText: string | null;
  updatedAt: string;
}) {
  const showNumber = !isChat && number !== undefined;
  const showPreview = isChat && Boolean(titleText && previewText);
  return (
    <>
      {showNumber ? <Text style={styles.noteNumber}>{String(number).padStart(2, '0')}</Text> : null}
      <View style={isChat ? styles.body : [styles.body, styles.noteBody]}>
        <Text
          ellipsizeMode="tail"
          numberOfLines={1}
          style={isChat ? styles.title : [styles.title, styles.noteTitle]}
        >
          {primaryText}
        </Text>
        {showPreview ? (
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.preview}>
            {previewText}
          </Text>
        ) : null}
      </View>
      {isChat ? (
        <Text style={styles.meta}>{formatRelativeAge(updatedAt).replace(' ago', '')}</Text>
      ) : null}
    </>
  );
}

function InboxItemContent({
  background,
  item,
  isChat,
  number,
  onAccessibilityAction,
  onOpen,
  onShare,
  previewText,
  primaryText,
  styles,
  titleText,
}: {
  background: string;
  item: InboxStreamItemData;
  isChat: boolean;
  number?: number;
  onAccessibilityAction: () => void;
  onOpen: (event: { preventDefault: () => void }) => void;
  onShare: () => void;
  previewText: string | null;
  primaryText: string;
  styles: ItemStyles;
  titleText: string | null;
}) {
  const actionLabel = isChat ? t.inbox.item.archiveChat : t.inbox.item.deleteNote.menu;
  const accessibilityLabel = isChat
    ? [primaryText, titleText ? previewText : null, formatRelativeAge(item.updatedAt)]
        .filter(Boolean)
        .join(', ')
    : primaryText;
  return (
    <Link asChild href={item.route} onPress={onOpen}>
      <Link.Trigger withAppleZoom>
        <Pressable
          accessibilityActions={[
            {
              name: isChat ? 'archive' : 'delete',
              label: actionLabel,
            },
          ]}
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="button"
          onAccessibilityAction={onAccessibilityAction}
          style={isChat ? styles.row : { ...styles.row, ...styles.noteRow }}
          testID={`inbox-item-${isChat ? 'chat' : 'note'}-open`}
        >
          <InboxItemText
            isChat={isChat}
            number={number}
            previewText={previewText}
            primaryText={primaryText}
            styles={styles}
            titleText={titleText}
            updatedAt={item.updatedAt}
          />
        </Pressable>
      </Link.Trigger>
      <InboxItemMenu
        background={background}
        isChat={isChat}
        onAccessibilityAction={onAccessibilityAction}
        onShare={onShare}
      />
    </Link>
  );
}

export const InboxStreamItem = memo(({ isNew = false, item, number }: InboxStreamItemProps) => {
  const reducedMotion = useReducedMotion();
  const titleText = cleanText(item.title);
  const previewText = cleanText(item.preview ? stripPreviewMarkdown(item.preview) : item.preview);
  const primaryText = titleText ?? previewText ?? t.inbox.item.untitled;
  const isChat = item.kind === 'chat';
  const { background } = useAppTheme().colors;
  const styles = useInboxStreamItemStyles();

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

  useEffect(() => {
    dragX.set(0);
  }, [dragX, item.id]);

  const closeSwipe = useCallback(() => {
    dragX.set(withTiming(0, instantOr(nativeMotionTiming.enter, reducedMotion)));
  }, [dragX, reducedMotion]);

  const beginExit = useCallback(
    (commit: () => void) => {
      setIsLeaving(true);
      leaving.set(withTiming(0, nativeMotionTiming.exit));
      exitTimer.schedule(commit, EXIT_COMMIT_DELAY_MS);
    },
    [exitTimer, leaving],
  );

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
    .onBegin(() => {
      'worklet';
      pressed.set(withSpring(1, nativeMotionSprings.snappy));
    })
    .onStart(() => {
      'worklet';
      startOffset.set(dragX.value);
    })
    .onUpdate((event) => {
      'worklet';
      dragX.set(nextDragOffset(startOffset.value, event.translationX));
    })
    .onEnd((event) => {
      'worklet';
      if (shouldCommitSwipe(dragX.value, event.velocityX)) {
        scheduleOnRN(commitAction);
        return;
      }
      const reveal = shouldRevealSwipe(dragX.value, event.velocityX);
      dragX.set(
        withTiming(reveal ? -ACTION_WIDTH : 0, instantOr(nativeMotionTiming.enter, reducedMotion)),
      );
    })
    .onFinalize(() => {
      'worklet';
      pressed.set(withSpring(0, nativeMotionSprings.snappy));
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
        <InboxItemActionPanel
          animatedStyle={actionPanelStyle}
          commitAction={commitAction}
          isChat={isChat}
          styles={styles}
        />
        <GestureDetector gesture={swipe}>
          <Reanimated.View style={[styles.dragSurface, dragStyle]}>
            <InboxItemContent
              background={background}
              isChat={isChat}
              item={item}
              number={number}
              onAccessibilityAction={handleAccessibilityAction}
              onOpen={onOpen}
              onShare={handleShare}
              previewText={previewText}
              primaryText={primaryText}
              styles={styles}
              titleText={titleText}
            />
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
