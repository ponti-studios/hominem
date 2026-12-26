import { memo } from 'react';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Checkbox } from '~/components/ui/checkbox';
import { PressableRow } from '~/components/ui/pressable-row';
import { taskDurationMinutes, type TaskListItem } from '~/services/tasks/task-types';

import { taskTimeLabel } from './task-time';

interface TaskRowProps {
  divider?: boolean;
  fresh?: boolean;
  item: TaskListItem;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
}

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
  }));
  const minutes = taskDurationMinutes(item);
  const when = taskTimeLabel(item);
  const meta = [when, minutes ? `${minutes} min` : null].filter(Boolean).join(' · ');
  const completed = item.status === 'completed';
  return (
    <PressableRow
      accessibilityLabel={item.title}
      onPress={() => onOpen(item)}
      style={[styles.row, fresh && styles.fresh]}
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
        {meta ? (
          <AppText variant="footnote" tone="mutedForeground">
            {meta}
          </AppText>
        ) : null}
      </View>
    </PressableRow>
  );
});
