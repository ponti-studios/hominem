import { taskSuggestions } from '@hominem/rpc/task-change';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Checkbox } from '~/components/ui/checkbox';
import { DangerRow } from '~/components/ui/danger-row';
import AppIcon from '~/components/ui/icon';
import { InlineText } from '~/components/ui/inline-text';
import { PressableRow } from '~/components/ui/pressable-row';
import { confirmRemoval } from '~/components/ui/prompts';
import { Notice, RowGroup } from '~/components/ui/screen-kit';
import type { TaskPatch } from '~/services/tasks/sync/task-service';
import type { TaskListItem } from '~/services/tasks/task-types';
import { useTaskComplete } from '~/services/tasks/use-task-complete';
import { useTaskDelete } from '~/services/tasks/use-task-delete';
import { useTaskUpdate } from '~/services/tasks/use-task-update';
import { useTasksQuery } from '~/services/tasks/use-tasks-query';

import { createTypingView } from './keep-typing-in-view';
import { Subtasks } from './Subtasks';
import type { CommandReply } from './task-command-reply';
import { subtasksOf } from './task-time';
import { TaskCommandBox } from './TaskCommandBox';
import { TaskProperties } from './TaskProperties';

const TITLE_LIMIT = 120;
const NOTES_LIMIT = 2000;

function ParentRow({ onPress, title }: { onPress: () => void; title: string }) {
  const { mutedForeground } = useAppTheme().colors;
  return (
    <PressableRow
      accessibilityLabel={`Back to ${title}`}
      align="center"
      gap={6}
      minHeight={44}
      onPress={onPress}
      row
      testID="task-parent"
    >
      <AppIcon name="chevron.left" size={16} tintColor={mutedForeground} />
      <AppText fill numberOfLines={1} tone="mutedForeground" variant="subhead">
        {title}
      </AppText>
    </PressableRow>
  );
}

function TaskDetailBody({
  header,
  onDeleted,
  onOpenSubtask,
  onTaskDeleted,
  subtasks,
  task,
}: {
  header: ReactNode;
  onDeleted: () => void;
  onOpenSubtask: (task: TaskListItem) => void;
  onTaskDeleted: (reply: CommandReply) => void;
  subtasks: TaskListItem[];
  task: TaskListItem;
}) {
  const complete = useTaskComplete();
  const remove = useTaskDelete();
  const update = useTaskUpdate();
  const [failed, setFailed] = useState(false);
  const [typing] = useState(createTypingView);
  const styles = useStyles((theme) => ({
    content: { gap: 18 },
    done: { color: theme.colors.mutedForeground, textDecorationLine: 'line-through' },
    notes: { fontSize: 16, lineHeight: 23 },
    scroll: { flexGrow: 0, flexShrink: 1 },
    title: { ...theme.textVariants.title2, flex: 1 },
    top: { alignItems: 'flex-start', flexDirection: 'row', gap: 14 },
  }));
  const completed = task.status === 'completed';
  const onError = () => setFailed(true);

  async function save(patch: TaskPatch) {
    try {
      await update.mutateAsync({ patch, taskId: task.id });
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }

  const toggle = ({ id, status }: TaskListItem) =>
    complete.mutate({ completed: status !== 'completed', taskId: id }, { onError });

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      onLayout={typing.onLayout}
      ref={(view) => typing.setScroll(view)}
      showsVerticalScrollIndicator={false}
      style={styles.scroll}
    >
      {header}
      <View style={styles.top}>
        <Checkbox
          accessibilityLabel={completed ? 'Mark incomplete' : 'Mark complete'}
          checked={completed}
          onToggle={() => toggle(task)}
          testID="task-toggle"
        />
        <InlineText
          label="Title"
          maxLength={TITLE_LIMIT}
          onSave={(title) => save({ title })}
          required
          style={[styles.title, completed ? styles.done : null]}
          testID="task-title"
          value={task.title}
        />
      </View>
      {failed ? <Notice>Couldn’t save. Try again</Notice> : null}
      <InlineText
        label="Notes"
        maxLength={NOTES_LIMIT}
        multiline
        onSave={(notes) => save({ notes: notes || null })}
        placeholder="Notes"
        style={styles.notes}
        testID="task-notes"
        value={task.notes ?? ''}
      />
      <View {...typing.block('properties')}>
        <TaskProperties onError={onError} save={save} task={task} />
      </View>
      {task.parentTaskId ? null : (
        <View {...typing.block('subtasks')}>
          <Subtasks
            onError={onError}
            onOpen={onOpenSubtask}
            onToggle={toggle}
            parentId={task.id}
            tasks={subtasks}
          />
        </View>
      )}
      <View {...typing.block('command')}>
        <TaskCommandBox
          onCurrentDeleted={onTaskDeleted}
          placeholder="Change this task…"
          suggestions={taskSuggestions(completed)}
          taskId={task.id}
        />
      </View>
      <RowGroup>
        <DangerRow
          onPress={() =>
            confirmRemoval(
              'Delete this task?',
              () => {
                onDeleted();
                remove.mutate(task.id);
              },
              { action: 'Delete', message: task.title },
            )
          }
          testID="task-delete"
          title="Delete"
        />
      </RowGroup>
    </ScrollView>
  );
}

/** One task and everything about it. Opening a subtask stays in the same sheet. */
export function TaskDetailSheet({
  onClose,
  onTaskDeleted,
  taskId,
}: {
  onClose: () => void;
  onTaskDeleted: (reply: CommandReply) => void;
  taskId: string | null;
}) {
  const { data: tasks = [] } = useTasksQuery();
  const [openedId, setOpenedId] = useState(taskId);
  const [subtaskId, setSubtaskId] = useState<string | null>(null);
  const [lastShown, setLastShown] = useState<TaskListItem | null>(null);
  if (taskId !== openedId) {
    setOpenedId(taskId);
    setSubtaskId(null);
  }
  const opened = tasks.find((task) => task.id === taskId);
  const current = tasks.find((task) => task.id === subtaskId) ?? opened;
  if (current && current !== lastShown) {
    setLastShown(current);
  }
  // Kept while the sheet slides away, when nothing is open any more.
  const shown = current ?? lastShown;
  const parent = tasks.find((task) => task.id === shown?.parentTaskId);

  return (
    <BottomSheet onClose={onClose} testID="task-detail" visible={opened !== undefined}>
      {shown ? (
        <TaskDetailBody
          header={
            parent ? (
              <ParentRow onPress={() => setSubtaskId(parent.id)} title={parent.title} />
            ) : null
          }
          key={shown.id}
          onDeleted={() => (subtaskId ? setSubtaskId(null) : onClose())}
          onOpenSubtask={(subtask) => setSubtaskId(subtask.id)}
          onTaskDeleted={onTaskDeleted}
          subtasks={subtasksOf(tasks, shown.id)}
          task={shown}
        />
      ) : null}
    </BottomSheet>
  );
}
