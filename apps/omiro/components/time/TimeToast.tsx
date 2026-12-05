import { Pressable, Text, View } from 'react-native';
import Animated, { FadeOutUp, useReducedMotion } from 'react-native-reanimated';

import { useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon from '~/components/ui/icon';
import { Surface } from '~/components/ui/surface';
import { glassPopIn } from '~/services/motion/native-motion';

export interface TimeToastModel {
  action?: { label: string; onPress: () => void };
  badge?: string;
  detail?: string;
  id: number;
  message: string;
  tone: 'error' | 'success';
}

interface TimeToastProps {
  // Distance from the top edge of the screen's content area.
  top: number;
  onDismiss: () => void;
  toast: TimeToastModel;
}

// Transient feedback floating above the capture bar, on a floating surface. Success has a
// primary badge; errors a destructive ring, a destructive badge and a retry.
export function TimeToast({ onDismiss, toast, top }: TimeToastProps) {
  const reducedMotion = useReducedMotion();
  const { destructiveForeground, primaryForeground } = useAppTheme().colors;
  const isError = toast.tone === 'error';
  const styles = useStyles((theme) => ({
    toast: { left: 16, position: 'absolute', right: 16, top },
    surface: {
      alignItems: 'center',
      borderColor: theme.colors.destructive,
      borderWidth: isError ? 2 : 0,
      flexDirection: 'row',
      gap: 14,
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    badge: {
      alignItems: 'center',
      backgroundColor: isError ? theme.colors.destructive : theme.colors.primary,
      borderRadius: borderRadii.xl,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    badgeText: {
      ...theme.textVariants.subhead,
      color: isError ? theme.colors.destructiveForeground : theme.colors.primaryForeground,
      fontWeight: '600',
    },
    body: { flex: 1, gap: 1 },
    message: {
      ...theme.textVariants.headline,
      color: theme.colors.foreground,
    },
    detail: {
      ...theme.textVariants.footnote,
      color: theme.colors.foreground,
      opacity: 0.7,
    },
    action: {
      ...theme.textVariants.subhead,
      color: theme.colors.primaryText,
      fontWeight: '600',
    },
  }));

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      entering={reducedMotion ? undefined : glassPopIn}
      exiting={reducedMotion ? undefined : FadeOutUp.duration(160)}
      style={styles.toast}
      testID={isError ? 'time-error-toast' : 'time-success-toast'}
    >
      <Surface radius="xl" style={styles.surface}>
        <View style={styles.badge}>
          {isError ? (
            <AppIcon name="wifi.slash" size={22} tintColor={destructiveForeground} />
          ) : (
            <Text style={styles.badgeText}>{toast.badge ?? ''}</Text>
          )}
        </View>
        <View style={styles.body}>
          <Text numberOfLines={2} style={styles.message}>
            {toast.message}
          </Text>
          {toast.detail ? (
            <Text numberOfLines={1} style={styles.detail}>
              {toast.detail}
            </Text>
          ) : null}
        </View>
        {toast.action ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => {
              toast.action?.onPress();
              onDismiss();
            }}
            testID="time-toast-action"
          >
            <Text style={styles.action}>{toast.action.label}</Text>
          </Pressable>
        ) : null}
        {isError ? (
          <Pressable
            accessibilityLabel="Dismiss"
            accessibilityRole="button"
            hitSlop={10}
            onPress={onDismiss}
            testID="time-toast-dismiss"
          >
            <AppIcon name="xmark" size={16} />
          </Pressable>
        ) : null}
      </Surface>
    </Animated.View>
  );
}
