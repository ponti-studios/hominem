import { listSuggestions } from '@hominem/rpc/task-change';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ComposerDock, useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { useStyles } from '~/components/theme';
import { Chip } from '~/components/ui/chip';
import { ALL_TASKS_ROUTE } from '~/services/navigation/routes';
import { useRemindersImport } from '~/services/tasks/import/use-reminders-import';
import type { TaskListItem } from '~/services/tasks/task-types';
import { useTaskComplete } from '~/services/tasks/use-task-complete';
import { useTaskDelete } from '~/services/tasks/use-task-delete';
import { useTaskUpdate } from '~/services/tasks/use-task-update';
import { useTasksQuery } from '~/services/tasks/use-tasks-query';

import { CarriedOverRow } from './CarriedOverRow';
import { ImportPrompt } from './ImportPrompt';
import { InboxRow } from './InboxRow';
import { MoveSheet } from './MoveSheet';
import type { CommandReply, CommandResult } from './task-command-reply';
import {
  dayAndTimeLabel,
  getInboxTasks,
  groupTasks,
  moveToDayPatch,
  subtaskProgress,
  type TaskSections,
} from './task-time';
import { TaskCommandBox } from './TaskCommandBox';
import { TaskDetailSheet } from './TaskDetailSheet';
import { TaskRow } from './TaskList';
import { TaskSectionHeader } from './TaskSectionHeader';
import { TodayClearCard } from './TodayClearCard';

type SubtaskProgress = ReturnType<typeof subtaskProgress>;
type TasksStyles = ReturnType<typeof useTasksScreenStyles>;

function useTasksScreenStyles() {
  const { top: statusBarHeight } = useSafeAreaInsets();
  return useStyles((theme) => ({
    container: { backgroundColor: theme.colors.background, flex: 1, paddingTop: statusBarHeight },
    list: { flex: 1 },
    content: { paddingHorizontal: theme.spacing['2xl'] },
    more: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
      fontWeight: '600',
      paddingTop: 12,
      textAlign: 'center',
    },
    empty: {
      ...theme.textVariants.callout,
      color: theme.colors.mutedForeground,
      paddingVertical: 24,
      textAlign: 'center',
    },
    inbox: { marginTop: 18 },
    foundChip: { marginBottom: 12 },
    hero: { paddingBottom: 4, paddingTop: 20 },
    heroCount: {
      ...theme.textVariants.display,
      color: theme.colors.foreground,
      fontSize: 72,
      letterSpacing: -2,
      lineHeight: 78,
    },
    heroLabel: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground, marginTop: 2 },
    dockFloat: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  }));
}

function FoundTasksSection({
  freshIds,
  found,
  onClear,
  onOpen,
  onToggle,
  styles,
  tasks,
}: {
  freshIds: ReadonlySet<string>;
  found: { reply: string; ids: string[] };
  onClear: () => void;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
  styles: TasksStyles;
  tasks: TaskListItem[];
}) {
  return (
    <>
      <View style={styles.foundChip}>
        <Chip
          icon="xmark"
          label={`${found.reply} · Show all`}
          onPress={onClear}
          testID="tasks-found"
          tone="card"
        />
      </View>
      {tasks.map((task) => (
        <TaskRow
          fresh={freshIds.has(task.id)}
          item={task}
          key={task.id}
          onOpen={onOpen}
          onToggle={onToggle}
        />
      ))}
    </>
  );
}

function TodayHero({ count }: { count: number }) {
  const styles = useTasksScreenStyles();
  return (
    <View style={styles.hero}>
      <Text style={styles.heroCount}>{count}</Text>
      <Text style={styles.heroLabel}>to do today</Text>
    </View>
  );
}

function CarriedOverSection({
  freshIds,
  onDrop,
  onMove,
  onOpen,
  onToggle,
  tasks,
}: {
  freshIds: ReadonlySet<string>;
  onDrop: (task: TaskListItem) => void;
  onMove: (task: TaskListItem) => void;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
  tasks: TaskListItem[];
}) {
  if (tasks.length === 0) {
    return null;
  }
  return (
    <>
      <TaskSectionHeader detail={`${tasks.length}`} title="Carried over" />
      {tasks.map((task) => (
        <CarriedOverRow
          fresh={freshIds.has(task.id)}
          key={task.id}
          onDone={onToggle}
          onDrop={onDrop}
          onMove={onMove}
          onOpen={onOpen}
          task={task}
        />
      ))}
    </>
  );
}

function TodaySection({
  freshIds,
  onOpen,
  onToggle,
  progress,
  sections,
  showToday,
}: {
  freshIds: ReadonlySet<string>;
  onOpen: (task: TaskListItem) => void;
  onToggle: (task: TaskListItem) => void;
  progress: SubtaskProgress;
  sections: TaskSections;
  showToday: boolean;
}) {
  if (!showToday) {
    return null;
  }
  const empty = sections.today.length === 0;
  const hideHeader = empty && sections.carriedOver.length === 0;
  return (
    <>
      {hideHeader ? null : <TaskSectionHeader title="Today" />}
      {empty ? <TodayClearCard /> : null}
      {sections.today.map((task) => (
        <TaskRow
          fresh={freshIds.has(task.id)}
          item={task}
          key={task.id}
          onOpen={onOpen}
          onToggle={onToggle}
          subtasks={progress.get(task.id)}
        />
      ))}
    </>
  );
}

function UpcomingSection({
  freshIds,
  onOpen,
  onShowAll,
  onToggle,
  progress,
  sections,
  styles,
}: {
  freshIds: ReadonlySet<string>;
  onOpen: (task: TaskListItem) => void;
  onShowAll: () => void;
  onToggle: (task: TaskListItem) => void;
  progress: SubtaskProgress;
  sections: TaskSections;
  styles: TasksStyles;
}) {
  if (sections.upcoming.length === 0) {
    return null;
  }
  return (
    <>
      <TaskSectionHeader title="Upcoming" />
      {sections.upcoming.map((task) => (
        <TaskRow
          fresh={freshIds.has(task.id)}
          item={task}
          key={task.id}
          onOpen={onOpen}
          onToggle={onToggle}
          subtasks={progress.get(task.id)}
          when={dayAndTimeLabel(task)}
        />
      ))}
      {sections.moreThisWeek > 0 ? (
        <Pressable accessibilityRole="button" onPress={onShowAll} testID="tasks-more">
          <Text style={styles.more}>{`+${sections.moreThisWeek} this week`}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

function AllTasksSection({
  freshIds,
  inboxCount,
  isEmpty,
  onDrop,
  onMove,
  onOpen,
  onOpenInbox,
  onShowAll,
  onToggle,
  progress,
  reminders,
  sections,
  showToday,
  styles,
}: {
  freshIds: ReadonlySet<string>;
  inboxCount: number;
  isEmpty: boolean;
  onDrop: (task: TaskListItem) => void;
  onMove: (task: TaskListItem) => void;
  onOpen: (task: TaskListItem) => void;
  onOpenInbox: () => void;
  onShowAll: () => void;
  onToggle: (task: TaskListItem) => void;
  progress: SubtaskProgress;
  reminders: ReturnType<typeof useRemindersImport>;
  sections: TaskSections;
  showToday: boolean;
  styles: TasksStyles;
}) {
  return (
    <>
      {reminders.state.kind === 'ask' ? (
        <ImportPrompt
          busy={reminders.busy}
          count={reminders.state.count}
          onImport={reminders.importAll}
          onStartFresh={reminders.startFresh}
        />
      ) : null}
      {sections.today.length > 0 ? <TodayHero count={sections.today.length} /> : null}
      <CarriedOverSection
        freshIds={freshIds}
        onDrop={onDrop}
        onMove={onMove}
        onOpen={onOpen}
        onToggle={onToggle}
        tasks={sections.carriedOver}
      />
      <TodaySection
        freshIds={freshIds}
        onOpen={onOpen}
        onToggle={onToggle}
        progress={progress}
        sections={sections}
        showToday={showToday}
      />
      <UpcomingSection
        freshIds={freshIds}
        onOpen={onOpen}
        onShowAll={onShowAll}
        onToggle={onToggle}
        progress={progress}
        sections={sections}
        styles={styles}
      />
      {isEmpty ? <Text style={styles.empty}>You have no open tasks.</Text> : null}
      {inboxCount > 0 ? (
        <View style={styles.inbox}>
          <InboxRow count={inboxCount} onPress={onOpenInbox} />
        </View>
      ) : null}
    </>
  );
}

function TasksDock({
  add,
  carried,
  onChanged,
  onFound,
  onHeightChange,
  openTitles,
  restingInset,
}: {
  add: string | undefined;
  carried: { key: number; reply: CommandReply } | null;
  onChanged: (ids: string[]) => void;
  onFound: (reply: string, matches: CommandResult['matches']) => void;
  onHeightChange: (height: number) => void;
  openTitles: string[];
  restingInset: number;
}) {
  const styles = useTasksScreenStyles();
  return (
    <View pointerEvents="box-none" style={styles.dockFloat}>
      <ComposerDock restingInset={restingInset} testID="tasks-composer-dock">
        <View
          pointerEvents="box-none"
          onLayout={(event) => onHeightChange(event.nativeEvent.layout.height)}
        >
          <TaskCommandBox
            autoFocus={add !== undefined}
            initialDraft={add}
            initialReply={carried?.reply}
            key={`${add ?? ''}:${carried?.key ?? 0}`}
            onChanged={onChanged}
            onFound={onFound}
            placeholder="Add, find, change or delete tasks…"
            suggestions={listSuggestions(openTitles)}
          />
        </View>
      </ComposerDock>
    </View>
  );
}

export function TasksScreen() {
  const { data: tasks = [], isRefetching, refetch } = useTasksQuery();
  const { mutate: toggleTask } = useTaskComplete();
  const update = useTaskUpdate();
  const remove = useTaskDelete();
  const reminders = useRemindersImport();
  const router = useRouter();
  const { add } = useLocalSearchParams<{ add?: string }>();
  const { inset: composerInset, restingInset } = useComposerDockMetrics();
  const [composerHeight, setComposerHeight] = useState(0);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  const [found, setFound] = useState<{ reply: string; ids: string[] } | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const [carried, setCarried] = useState<{ key: number; reply: CommandReply } | null>(null);

  const styles = useTasksScreenStyles();
  const sections = groupTasks(tasks);
  const inboxCount = getInboxTasks(tasks).length;
  const movingTask = tasks.find((task) => task.id === movingTaskId) ?? null;
  const foundTasks = found
    ? found.ids.flatMap((id) => tasks.find((task) => task.id === id) ?? [])
    : [];
  const freshIds = new Set(fresh);
  const progress = subtaskProgress(tasks);
  const openTitles = [...sections.carriedOver, ...sections.today, ...sections.upcoming]
    .concat(getInboxTasks(tasks))
    .map((task) => task.title);
  const showToday = sections.today.length > 0 || sections.doneToday > 0;
  const isEmpty =
    !showToday &&
    sections.carriedOver.length === 0 &&
    sections.upcoming.length === 0 &&
    inboxCount === 0 &&
    reminders.state.kind !== 'ask';

  const open = (task: TaskListItem) => setDetailTaskId(task.id);
  const toggle = (task: TaskListItem) =>
    toggleTask({ completed: task.status !== 'completed', taskId: task.id });
  const onChanged = (ids: string[]) => {
    setFresh(ids);
    if (ids.length > 0) {
      setFound(null);
    }
  };

  return (
    <View style={styles.container} testID="unscheduled-tasks-screen">
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: composerHeight + restingInset + composerInset + 16 },
        ]}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        refreshControl=<RefreshControl
          onRefresh={async () => {
            await refetch();
          }}
          refreshing={isRefetching}
        />
        scrollIndicatorInsets={{ bottom: composerHeight + restingInset + composerInset }}
        showsVerticalScrollIndicator={false}
        testID="unscheduled-task-list"
      >
        {found ? (
          <FoundTasksSection
            freshIds={freshIds}
            found={found}
            onClear={() => setFound(null)}
            onOpen={open}
            onToggle={toggle}
            styles={styles}
            tasks={foundTasks}
          />
        ) : (
          <AllTasksSection
            freshIds={freshIds}
            inboxCount={inboxCount}
            isEmpty={isEmpty}
            onDrop={(dropped) => remove.mutate(dropped.id)}
            onMove={(moved) => setMovingTaskId(moved.id)}
            onOpen={open}
            onOpenInbox={() => router.push('/tasks/place')}
            onShowAll={() => router.push(ALL_TASKS_ROUTE)}
            onToggle={toggle}
            progress={progress}
            reminders={reminders}
            sections={sections}
            showToday={showToday}
            styles={styles}
          />
        )}
      </ScrollView>
      <TasksDock
        add={add}
        carried={carried}
        onChanged={onChanged}
        onFound={(reply, matches) => setFound({ reply, ids: matches.map((task) => task.id) })}
        onHeightChange={setComposerHeight}
        openTitles={openTitles}
        restingInset={restingInset}
      />
      <TaskDetailSheet
        onClose={() => setDetailTaskId(null)}
        onTaskDeleted={(reply) => {
          setDetailTaskId(null);
          setCarried((previous) => ({ key: (previous?.key ?? 0) + 1, reply }));
        }}
        taskId={detailTaskId}
      />
      <MoveSheet
        onClose={() => setMovingTaskId(null)}
        onMove={(task, date) => {
          setMovingTaskId(null);
          update.mutate({ taskId: task.id, patch: moveToDayPatch(task, date) });
        }}
        task={movingTask}
      />
    </View>
  );
}
