import { memo } from 'react';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Checkbox } from '~/components/ui/checkbox';
import { PressableRow } from '~/components/ui/pressable-row';
import { taskDurationMinutes, type TaskListItem } from '~/services/tasks/task-types';

import { taskTimeLabel } from './task-time';

interface TaskRowProps {
  divider?: boolean;
  fresh?: boolean;
  /** Sits in a card that draws its own background, padding and hairlines. */
  grouped?: boolean;
  item: TaskListItem;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
  subtasks?: { done: number; total: number };
  /** Replaces the time of day, in lists that span more than one day. */
  when?: string | null;
}

export const TaskRow = memo(function TaskRow({
  divider = true,
  fresh = false,
  grouped = false,
  item,
  onOpen,
  onToggle,
  subtasks,
  when = taskTimeLabel(item),
}: TaskRowProps) {
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      backgroundColor: grouped ? undefined : theme.colors.background,
      borderBottomColor: theme.colors.border,
      borderBottomWidth: divider && !grouped ? 1 : 0,
      flexDirection: 'row',
      minHeight: 56,
      paddingLeft: grouped ? 14 : 0,
    },
    fresh: { backgroundColor: theme.colors.accent },
    text: {
      flex: 1,
      gap: 1,
      justifyContent: 'center',
      minHeight: 56,
      minWidth: 0,
      paddingLeft: 14,
      paddingRight: grouped ? 14 : 0,
      paddingVertical: 10,
    },
    title: { fontWeight: '500' },
    done: { opacity: 0.45, textDecorationLine: 'line-through' },
  }));
  const minutes = taskDurationMinutes(item);
  const completed = item.status === 'completed';
  const meta = [
    when,
    minutes ? `${minutes} min` : null,
    subtasks ? `${subtasks.done} of ${subtasks.total}` : null,
    item.priority === 'high' && !completed ? 'High' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, fresh && styles.fresh]}>
      <Checkbox
        accessibilityLabel={`${completed ? 'Mark incomplete' : 'Mark complete'}, ${item.title}`}
        checked={completed}
        onToggle={() => onToggle(item)}
        testID={`task-check-${item.id}`}
      />
      <PressableRow
        accessibilityLabel={[item.title, meta].filter(Boolean).join(', ')}
        onPress={() => onOpen(item)}
        style={styles.text}
        testID={`unscheduled-task-${item.id}`}
      >
        <AppText
          variant="headline"
          numberOfLines={2}
          style={[styles.title, completed && styles.done]}
        >
          {item.title}
        </AppText>
        {meta ? (
          <AppText variant="footnote" tone="mutedForeground">
            {meta}
          </AppText>
        ) : null}
      </PressableRow>
    </View>
  );
});
