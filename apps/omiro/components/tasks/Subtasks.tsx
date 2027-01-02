import { useState } from 'react';
import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Checkbox } from '~/components/ui/checkbox';
import AppIcon from '~/components/ui/icon';
import { PressableRow } from '~/components/ui/pressable-row';
import { InputRow, RowGroup } from '~/components/ui/screen-kit';
import type { TaskListItem } from '~/services/tasks/task-types';
import { useTaskCreate } from '~/services/tasks/use-task-create';

const TITLE_LIMIT = 120;

function SubtaskRow({
  onOpen,
  onToggle,
  task,
}: {
  onOpen: () => void;
  onToggle: () => void;
  task: TaskListItem;
}) {
  const { tertiary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', paddingLeft: 14 },
    done: { color: theme.colors.mutedForeground, textDecorationLine: 'line-through' },
  }));
  const completed = task.status === 'completed';
  return (
    <View style={styles.row}>
      <Checkbox
        accessibilityLabel={`${completed ? 'Mark incomplete' : 'Mark complete'}, ${task.title}`}
        checked={completed}
        onToggle={onToggle}
        testID={`subtask-check-${task.id}`}
      />
      <PressableRow
        accessibilityLabel={task.title}
        align="center"
        fill
        gap={12}
        minHeight={52}
        onPress={onOpen}
        paddingHorizontal={14}
        paddingVertical={8}
        row
        testID={`subtask-${task.id}`}
      >
        <AppText fill numberOfLines={2} style={completed ? styles.done : null}>
          {task.title}
        </AppText>
        <AppIcon name="chevron.right" size={13} tintColor={tertiary} />
      </PressableRow>
    </View>
  );
}

export function Subtasks({
  onError,
  onOpen,
  onToggle,
  parentId,
  tasks,
}: {
  onError: () => void;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
  parentId: string;
  tasks: TaskListItem[];
}) {
  const create = useTaskCreate();
  const [title, setTitle] = useState('');

  function add() {
    const next = title.trim();
    if (!next || create.isPending) {
      return;
    }
    create.mutate(
      { parentTaskId: parentId, title: next },
      {
        onError,
        onSuccess: () => setTitle((current) => (current.trim() === next ? '' : current)),
      },
    );
  }

  return (
    <RowGroup testID="subtasks" title="Subtasks">
      {tasks.map((task) => (
        <SubtaskRow
          key={task.id}
          onOpen={() => onOpen(task)}
          onToggle={() => onToggle(task)}
          task={task}
        />
      ))}
      <InputRow
        key="add"
        maxLength={TITLE_LIMIT}
        onChangeText={setTitle}
        onSubmitEditing={add}
        placeholder="Add a subtask"
        returnKeyType="done"
        submitBehavior="submit"
        testID="subtask-input"
        value={title}
      />
    </RowGroup>
  );
}
