import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Checkbox } from '~/components/ui';
import { taskDurationMinutes, type TaskListItem } from '~/services/tasks/task-types';

import { taskTimeLabel } from './task-time';

interface TaskRowProps {
  // Off when something below the row draws the hairline instead.
  divider?: boolean;
  // Just changed by the box, so it stands out.
  fresh?: boolean;
  item: TaskListItem;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
}

// One Thing: a flat row on the page ground with a hairline under it — no card.
export const TaskRow = memo(function TaskRow({
  divider = true,
  fresh = false,
  item,
  onOpen,
  onToggle,
}: TaskRowProps) {
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      borderBottomColor: theme.colors.border,
      borderBottomWidth: divider ? 1 : 0,
      flexDirection: 'row',
      gap: 14,
      minHeight: 56,
      paddingVertical: 10,
    },
    fresh: { backgroundColor: theme.colors.accent },
    body: { flex: 1, gap: 1, minWidth: 0 },
    title: { ...theme.textVariants.headline, color: theme.colors.foreground, fontWeight: '500' },
    meta: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
  }));
  const minutes = taskDurationMinutes(item);
  const when = taskTimeLabel(item);
  const meta = [when, minutes ? `${minutes} min` : null].filter(Boolean).join(' · ');
  const completed = item.status === 'completed';
  return (
    <Pressable
      accessibilityLabel={item.title}
      accessibilityRole="button"
      onPress={() => onOpen(item)}
      style={({ pressed }) => [styles.row, fresh && styles.fresh, pressed && { opacity: 0.85 }]}
      testID={`unscheduled-task-${item.id}`}
    >
      <Checkbox
        accessibilityLabel={completed ? 'Mark task incomplete' : 'Mark task complete'}
        checked={completed}
        onToggle={() => onToggle(item)}
      />
      <View style={styles.body}>
        <Text
          numberOfLines={2}
          style={[styles.title, completed && { opacity: 0.45, textDecorationLine: 'line-through' }]}
        >
          {item.title}
        </Text>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      </View>
    </Pressable>
  );
});
