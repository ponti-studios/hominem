import { taskSuggestions } from '@hominem/rpc/task-change';
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { BottomSheet, Checkbox, Chip } from '~/components/ui';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { taskDurationMinutes, type TaskListItem } from '~/services/tasks/task-types';
import { useTaskComplete } from '~/services/tasks/use-task-complete';
import { useTaskDelete } from '~/services/tasks/use-task-delete';

import type { CommandReply } from './task-command-reply';
import { taskTimeLabel } from './task-time';
import { TaskCommandBox } from './TaskCommandBox';

interface TaskDetailSheetProps {
  onClose: () => void;
  onError: (message: string) => void;
  /** Open the day picker for this task (the sheet behind this one). */
  onMove?: (task: TaskListItem) => void;
  /** The box deleted this task; the receipt moves to the screen behind. */
  onTaskDeleted: (reply: CommandReply) => void;
  task: TaskListItem | null;
}

// In-app task detail: complete or delete it, or say what to change. Reads the live task from the list so a toggle reflects at once.
export function TaskDetailSheet({
  onClose,
  onError,
  onMove,
  onTaskDeleted,
  task,
}: TaskDetailSheetProps) {
  const [lastTask, setLastTask] = useState<TaskListItem | null>(null);
  const complete = useTaskComplete();
  const remove = useTaskDelete();
  const colors = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    titleRow: { alignItems: 'center', flexDirection: 'row', gap: 14 },
    title: { ...theme.textVariants.title1, color: theme.colors.foreground, flex: 1 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    notes: {
      ...theme.textVariants.body,
      backgroundColor: theme.colors.background,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      color: theme.colors.foreground,
      padding: 16,
    },
    // Done / Move / Delete as one row of round icon buttons (tint of their
    // meaning + hairline border, same size).
    actions: { flexDirection: 'row', gap: 12 },
    round: { borderRadius: theme.borderRadii.pill },
    scroll: { flexGrow: 0, flexShrink: 1 },
    stack: { gap: 14 },
  }));
  // Hold the last task so the sheet keeps its content while animating out.
  if (task && task !== lastTask) {
    setLastTask(task);
  }
  const shown = task ?? lastTask;

  const toggle = () => {
    if (shown) {
      complete.mutate({ completed: shown.status !== 'completed', taskId: shown.id });
    }
  };

  const confirmDelete = () => {
    if (!shown) {
      return;
    }
    Alert.alert('Delete this task?', shown.title, [
      { style: 'cancel', text: 'Cancel' },
      {
        style: 'destructive',
        text: 'Delete',
        onPress: () => {
          remove.mutate(shown.id, { onError: () => onError('Unable to delete this task.') });
          onClose();
        },
      },
    ]);
  };

  const timeLabel = shown ? taskTimeLabel(shown) : null;
  const minutes = shown ? taskDurationMinutes(shown) : null;
  const completed = shown?.status === 'completed';

  return (
    <BottomSheet onClose={onClose} testID="task-detail" visible={task !== null}>
      {shown ? (
        <ScrollView
          contentContainerStyle={styles.stack}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.scroll}
        >
          <View style={styles.titleRow}>
            <Checkbox
              accessibilityLabel={completed ? 'Mark task incomplete' : 'Mark task complete'}
              checked={completed}
              onToggle={toggle}
            />
            <Text style={styles.title}>{shown.title}</Text>
          </View>
          <View style={styles.chips}>
            <Chip icon="calendar" label={timeLabel ?? 'No day yet'} />
            {minutes ? <Chip icon="clock" label={`${minutes} min`} /> : null}
            {shown.location ? <Chip icon="mappin.and.ellipse" label={shown.location} /> : null}
            {shown.listTitle ? <Chip icon="list.bullet" label={shown.listTitle} /> : null}
          </View>
          {shown.notes ? <Text style={styles.notes}>{shown.notes}</Text> : null}
          <View style={styles.actions}>
            <IconButton
              accessibilityLabel={completed ? 'Undo' : 'Done'}
              onPress={toggle}
              size="lg"
              style={[
                styles.round,
                { backgroundColor: completed ? colors.secondary : colors.accent },
              ]}
              testID="task-toggle"
            >
              <AppIcon
                name={completed ? 'arrow.uturn.backward' : 'checkmark'}
                size={20}
                tintColor={completed ? colors.foreground : colors.primary}
              />
            </IconButton>
            {onMove ? (
              <IconButton
                accessibilityLabel="Move"
                onPress={() => onMove(shown)}
                size="lg"
                style={[styles.round, { backgroundColor: colors.secondary }]}
                testID="task-move"
              >
                <AppIcon name="calendar" size={20} tintColor={colors.foreground} />
              </IconButton>
            ) : null}
            <IconButton
              accessibilityLabel="Delete task"
              onPress={confirmDelete}
              size="lg"
              style={[styles.round, { backgroundColor: colors.destructiveSubtle }]}
              testID="task-delete"
            >
              <AppIcon name="trash" size={20} tintColor={colors.destructiveText} />
            </IconButton>
          </View>
          <TaskCommandBox
            floating={false}
            key={shown.id}
            onCurrentDeleted={onTaskDeleted}
            placeholder="Change this task…"
            // Priority is not a feature in the app, so no example sets one.
            suggestions={taskSuggestions(completed).filter((text) => !text.includes('priority'))}
            taskId={shown.id}
          />
        </ScrollView>
      ) : null}
    </BottomSheet>
  );
}
