import { taskSuggestions } from '@hominem/rpc/task-change';
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Checkbox } from '~/components/ui/checkbox';
import { Chip } from '~/components/ui/chip';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { taskDurationMinutes, type TaskListItem } from '~/services/tasks/task-types';
import { useTaskComplete } from '~/services/tasks/use-task-complete';
import { useTaskDelete } from '~/services/tasks/use-task-delete';
import { useTaskUpdate } from '~/services/tasks/use-task-update';

import type { CommandReply } from './task-command-reply';
import { taskTimeLabel } from './task-time';
import { TaskCommandBox } from './TaskCommandBox';
import { TaskLocationField } from './TaskLocationField';

interface TaskDetailSheetProps {
  onClose: () => void;
  onError: (message: string) => void;
  onMove?: (task: TaskListItem) => void;
  onTaskDeleted: (reply: CommandReply) => void;
  task: TaskListItem | null;
}

function TaskMetaChips({ task }: { task: TaskListItem }) {
  const styles = useStyles(() => ({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } }));
  const timeLabel = taskTimeLabel(task);
  const minutes = taskDurationMinutes(task);
  return (
    <View style={styles.chips}>
      <Chip icon="calendar" label={timeLabel ?? 'No day yet'} />
      {minutes ? <Chip icon="clock" label={`${minutes} min`} /> : null}
      {task.listTitle ? <Chip icon="list.bullet" label={task.listTitle} /> : null}
    </View>
  );
}

function TaskDetailActions({
  completed,
  onDelete,
  onMove,
  onToggle,
  task,
}: {
  completed: boolean;
  onDelete: () => void;
  onMove?: (task: TaskListItem) => void;
  onToggle: () => void;
  task: TaskListItem;
}) {
  const colors = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    actions: { flexDirection: 'row', gap: 12 },
    round: { borderRadius: theme.borderRadii.pill },
  }));
  return (
    <View style={styles.actions}>
      <IconButton
        accessibilityLabel={completed ? 'Undo' : 'Done'}
        onPress={onToggle}
        size="lg"
        style={[styles.round, { backgroundColor: completed ? colors.secondary : colors.accent }]}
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
          onPress={() => onMove(task)}
          size="lg"
          style={[styles.round, { backgroundColor: colors.secondary }]}
          testID="task-move"
        >
          <AppIcon name="calendar" size={20} tintColor={colors.foreground} />
        </IconButton>
      ) : null}
      <IconButton
        accessibilityLabel="Delete task"
        onPress={onDelete}
        size="lg"
        style={[styles.round, { backgroundColor: colors.destructiveSubtle }]}
        testID="task-delete"
      >
        <AppIcon name="trash" size={20} tintColor={colors.destructiveText} />
      </IconButton>
    </View>
  );
}

function TaskDetailBody({
  onClose,
  onError,
  onMove,
  onTaskDeleted,
  task,
}: {
  onClose: () => void;
  onError: (message: string) => void;
  onMove?: (task: TaskListItem) => void;
  onTaskDeleted: (reply: CommandReply) => void;
  task: TaskListItem;
}) {
  const complete = useTaskComplete();
  const remove = useTaskDelete();
  const update = useTaskUpdate();
  const styles = useStyles((theme) => ({
    titleRow: { alignItems: 'center', flexDirection: 'row', gap: 14 },
    title: { ...theme.textVariants.title1, color: theme.colors.foreground, flex: 1 },
    notes: {
      ...theme.textVariants.body,
      backgroundColor: theme.colors.background,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      color: theme.colors.foreground,
      padding: 16,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    stack: { gap: 14 },
  }));
  const completed = task.status === 'completed';
  const suggestions = taskSuggestions(completed).filter((text) => !text.includes('priority'));

  const toggle = () => {
    complete.mutate({ completed: !completed, taskId: task.id });
  };

  const confirmDelete = () => {
    Alert.alert('Delete this task?', task.title, [
      { style: 'cancel', text: 'Cancel' },
      {
        style: 'destructive',
        text: 'Delete',
        onPress: () => {
          remove.mutate(task.id, { onError: () => onError('Unable to delete this task.') });
          onClose();
        },
      },
    ]);
  };

  return (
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
        <Text style={styles.title}>{task.title}</Text>
      </View>
      <TaskMetaChips task={task} />
      <TaskLocationField
        key={task.id}
        onError={onError}
        onSave={async (location) => {
          try {
            await update.mutateAsync({ patch: { location: location || null }, taskId: task.id });
            return true;
          } catch {
            return false;
          }
        }}
        value={task.location ?? ''}
      />
      {task.notes ? <Text style={styles.notes}>{task.notes}</Text> : null}
      <TaskDetailActions
        completed={completed}
        onDelete={confirmDelete}
        onMove={onMove}
        onToggle={toggle}
        task={task}
      />
      <TaskCommandBox
        key={task.id}
        onCurrentDeleted={onTaskDeleted}
        placeholder="Change this task…"
        suggestions={suggestions}
        taskId={task.id}
      />
    </ScrollView>
  );
}

export function TaskDetailSheet({
  onClose,
  onError,
  onMove,
  onTaskDeleted,
  task,
}: TaskDetailSheetProps) {
  const [lastTask, setLastTask] = useState<TaskListItem | null>(null);
  if (task && task !== lastTask) {
    setLastTask(task);
  }
  const shown = task ?? lastTask;

  return (
    <BottomSheet onClose={onClose} testID="task-detail" visible={task !== null}>
      {shown ? (
        <TaskDetailBody
          onClose={onClose}
          onError={onError}
          onMove={onMove}
          onTaskDeleted={onTaskDeleted}
          task={shown}
        />
      ) : null}
    </BottomSheet>
  );
}
