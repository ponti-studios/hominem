import { type ReactNode, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { fontFamilies, useAppTheme } from '~/components/theme';
import { transition } from '~/components/theme/motion';
import AppIcon from '~/components/ui/icon';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import t from '~/translations';

import type { parseReplySchedule } from './reply-schedule';

export function ReplySchedule({
  schedule,
  markdown,
}: {
  schedule: NonNullable<ReturnType<typeof parseReplySchedule>>;
  markdown: (value: string) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const { primary, foreground, mutedForeground } = useAppTheme().colors;
  const reduced = useReducedMotion();
  const { fontScale, width } = useWindowDimensions();
  const stacked = width / fontScale < 340;
  return (
    <Animated.View layout={reduced ? undefined : transition.layout} style={{ gap: 10 }}>
      {schedule.intro ? markdown(schedule.intro) : null}
      <Animated.View
        entering={transition.fadeIn}
        style={{
          borderLeftWidth: 3,
          borderColor: primary,
          paddingLeft: 16,
          gap: 14,
          paddingVertical: 5,
        }}
      >
        {schedule.rows.map(({ time, activity }) => (
          <View
            accessible
            key={`${time} ${activity}`}
            style={{ flexDirection: stacked ? 'column' : 'row', gap: stacked ? 4 : 12 }}
          >
            <Text
              style={{
                fontFamily: fontFamilies.numeric,
                fontVariant: ['tabular-nums'],
                color: mutedForeground,
                fontSize: 15,
                width: stacked ? undefined : 122 * fontScale,
                lineHeight: 22,
              }}
            >
              {time}
            </Text>
            <Text style={{ color: foreground, fontSize: 17, flexShrink: 1, lineHeight: 22 }}>
              {activity}
            </Text>
          </View>
        ))}
      </Animated.View>
      {schedule.reason ? (
        <Pressable
          accessibilityLabel={t.chat.schedule.whyThisTime}
          testID="chat-schedule-why"
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={{
            flexDirection: 'row',
            gap: 6,
            alignItems: 'center',
            minHeight: 44,
            alignSelf: 'flex-start',
          }}
        >
          <Text style={{ color: primary, fontSize: 16, fontWeight: '500' }}>
            {t.chat.schedule.whyThisTime}
          </Text>
          <AppIcon
            name={expanded ? 'chevron.down' : 'chevron.right'}
            size={13}
            tintColor={primary}
          />
        </Pressable>
      ) : null}
      {expanded ? (
        <Animated.View entering={transition.fadeIn}>{markdown(schedule.reason)}</Animated.View>
      ) : null}
    </Animated.View>
  );
}
