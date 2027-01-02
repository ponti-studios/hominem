import { formatDue } from '@hominem/rpc/task-when';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { EmptyState } from '~/components/ui/EmptyState';
import { GroupedList } from '~/components/ui/grouped-list';
import { ScreenStatus, Segmented } from '~/components/ui/screen-kit';
import type { TaskListItem } from '~/services/tasks/task-types';
import { useTaskComplete } from '~/services/tasks/use-task-complete';
import { useTasksQuery } from '~/services/tasks/use-tasks-query';

import { dayAndTimeLabel, getDoneTasks, groupOpenTasks, subtaskProgress } from './task-time';
import { TaskDetailSheet } from './TaskDetailSheet';
import { TaskRow } from './TaskList';

type TasksView = 'done' | 'open';

const VIEWS: { key: TasksView; label: string; testID: string }[] = [
  { key: 'open', label: 'Open', testID: 'all-tasks-open' },
  { key: 'done', label: 'Done', testID: 'all-tasks-done' },
];

const keyOf = (task: TaskListItem) => task.id;

/** Every task there is, which Today leaves out on purpose. */
export function AllTasksScreen() {
  const { data, isError, isPending, isRefetching, refetch } = useTasksQuery();
  const complete = useTaskComplete();
  const [view, setView] = useState<TasksView>('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const styles = useStyles(() => ({ header: { paddingBottom: 14 } }));
  const tasks = useMemo(() => data ?? [], [data]);
  const progress = useMemo(() => subtaskProgress(tasks), [tasks]);
  const sections = useMemo(
    () =>
      view === 'open'
        ? groupOpenTasks(tasks).map((group) => ({
            data: group.tasks,
            key: group.key,
            title: group.title,
          }))
        : [{ data: getDoneTasks(tasks), key: 'done' }],
    [tasks, view],
  );
  const refresh = () => {
    void refetch();
  };

  return (
    <>
      <GroupedList
        empty={
          isPending || isError ? (
            <ScreenStatus error={isError} onRetry={refresh} title="Tasks unavailable" />
          ) : (
            <EmptyState
              icon="checkmark.circle"
              title={view === 'open' ? 'Nothing open' : 'Nothing done yet'}
            />
          )
        }
        header={
          <View style={styles.header}>
            <Segmented onChange={setView} options={VIEWS} value={view} />
          </View>
        }
        keyOf={keyOf}
        onRefresh={refresh}
        refreshing={isRefetching}
        renderRow={(task) => (
          <TaskRow
            grouped
            item={task}
            onOpen={() => setOpenId(task.id)}
            onToggle={() =>
              complete.mutate(
                { completed: task.status !== 'completed', taskId: task.id },
                { onError: () => Alert.alert('Couldn’t save this task') },
              )
            }
            subtasks={progress.get(task.id)}
            when={
              task.status === 'completed'
                ? task.completedAt && formatDue(task.completedAt)
                : dayAndTimeLabel(task)
            }
          />
        )}
        sections={sections}
        testID="all-tasks"
      />
      <TaskDetailSheet
        onClose={() => setOpenId(null)}
        onTaskDeleted={() => setOpenId(null)}
        taskId={openId}
      />
    </>
  );
}
