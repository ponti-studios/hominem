import { Pressable, Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import type { TaskListItem } from '~/services/tasks/task-types';

import { TaskRow } from './TaskList';

interface CarriedOverRowProps {
  fresh?: boolean;
  task: TaskListItem;
  onOpen: (task: TaskListItem) => void;
  onDone: (task: TaskListItem) => void;
  onMove: (task: TaskListItem) => void;
  onDrop: (task: TaskListItem) => void;
}

// A task left over from an earlier day. It asks for a decision on the spot:
// finish it, give it a new day, or let it go.
export function CarriedOverRow({
  fresh,
  task,
  onOpen,
  onDone,
  onMove,
  onDrop,
}: CarriedOverRowProps) {
  const styles = useStyles((theme) => ({
    wrap: { borderBottomColor: theme.colors.border, borderBottomWidth: 1 },
    // Indented to line up with the title, past the checkbox.
    actions: { flexDirection: 'row', gap: 8, paddingBottom: 12, paddingLeft: 44 },
    button: {
      alignItems: 'center',
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.pill,
      borderWidth: 1,
      height: 36,
      justifyContent: 'center',
      paddingHorizontal: 18,
    },
    done: { backgroundColor: theme.colors.accent },
    label: { ...theme.textVariants.chip, color: theme.colors.foreground, fontWeight: '600' },
    doneLabel: { color: theme.colors.primaryText },
    dropLabel: { color: theme.colors.destructiveText },
  }));
  const actions = [
    { key: 'done', label: 'Done', run: onDone, button: styles.done, text: styles.doneLabel },
    { key: 'move', label: 'Move', run: onMove },
    { key: 'drop', label: 'Drop', run: onDrop, text: styles.dropLabel },
  ];
  return (
    <View style={styles.wrap}>
      <TaskRow divider={false} fresh={fresh} item={task} onOpen={onOpen} onToggle={onDone} />
      <View style={styles.actions}>
        {actions.map((action) => (
          <Pressable
            accessibilityLabel={`${action.label} ${task.title}`}
            accessibilityRole="button"
            key={action.key}
            onPress={() => action.run(task)}
            style={({ pressed }) => [styles.button, action.button, pressed && { opacity: 0.7 }]}
            testID={`carried-${action.key}-${task.id}`}
          >
            <Text style={[styles.label, action.text]}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
