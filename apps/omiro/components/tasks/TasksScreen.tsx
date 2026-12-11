import { listSuggestions } from '@hominem/rpc/task-change';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ComposerDock, useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { ComposerReveal } from '~/components/composer/ComposerReveal';
import { RootHeader } from '~/components/navigation/root-header';
import { useAppTheme, useStyles } from '~/components/theme';
import { Chip } from '~/components/ui';
import AppIcon from '~/components/ui/icon';
import { useRemindersImport } from '~/services/tasks/import/use-reminders-import';
import type { TaskListItem } from '~/services/tasks/task-types';
import { useTaskComplete } from '~/services/tasks/use-task-complete';
import { useTaskUpdate } from '~/services/tasks/use-task-update';
import { useTasksQuery } from '~/services/tasks/use-tasks-query';
import t from '~/translations';

import { ImportPrompt } from './ImportPrompt';
import { InboxRow } from './InboxRow';
import { MoveSheet } from './MoveSheet';
import type { CommandReply } from './task-command-reply';
import { getInboxTasks, groupTasks, moveToDayPatch } from './task-time';
import { TaskCommandBox } from './TaskCommandBox';
import { TaskDetailSheet } from './TaskDetailSheet';
import { TaskRow } from './TaskList';
import { TaskSectionHeader } from './TaskSectionHeader';
import { TodayClearCard } from './TodayClearCard';

// The Tasks page: what was left from earlier days, today, and the next few
// days, then a single "to place" row for tasks with no day yet.
export function TasksScreen() {
  const { data: tasks = [], isRefetching, refetch } = useTasksQuery();
  const { mutate: toggleTask } = useTaskComplete();
  const update = useTaskUpdate();
  const reminders = useRemindersImport();
  const router = useRouter();
  // Set by the New Task quick action and the Add Task shortcut.
  const { add } = useLocalSearchParams<{ add?: string }>();
  const { inset: composerInset, restingInset } = useComposerDockMetrics({ aboveDock: true });
  // These screens have no navigation bar, so they keep their rows out from under the status bar.
  const { top: statusBarHeight } = useSafeAreaInsets();
  const [composerHeight, setComposerHeight] = useState(0);
  // The composer is folded away until the button opens it. A quick add (the `add` param) opens it.
  const [composerOpen, setComposerOpen] = useState(add !== undefined);
  // A new `add` (a quick action fired while Tasks is already mounted) reopens it.
  const [seenAdd, setSeenAdd] = useState(add);
  if (add !== seenAdd) {
    setSeenAdd(add);
    if (add !== undefined) {
      setComposerOpen(true);
    }
  }
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  // The answer to a question typed in the box, shown in place of the sections.
  const [found, setFound] = useState<{ reply: string; ids: string[] } | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  // A receipt handed over by the task sheet after it deleted its own task.
  const [carried, setCarried] = useState<{ key: number; reply: CommandReply } | null>(null);

  const sections = groupTasks(tasks);
  const inboxCount = getInboxTasks(tasks).length;
  const detailTask = tasks.find((task) => task.id === detailTaskId) ?? null;
  const movingTask = tasks.find((task) => task.id === movingTaskId) ?? null;
  // Read from the live list, so ticking or deleting a found task shows right away.
  const foundTasks = found
    ? found.ids.flatMap((id) => tasks.find((task) => task.id === id) ?? [])
    : [];
  const freshIds = new Set(fresh);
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

  const [carriedOpen, setCarriedOpen] = useState(false);
  const { mutedForeground } = useAppTheme().colors;

  const styles = useStyles((theme) => ({
    container: { backgroundColor: theme.colors.background, flex: 1, paddingTop: statusBarHeight },
    list: { flex: 1 },
    content: { paddingHorizontal: theme.spacing['2xl'] },
    header: { paddingBottom: 12, paddingHorizontal: theme.spacing['2xl'], paddingTop: 6 },
    // The composer floats over the list rather than sitting below it.
    dockFloat: { bottom: 0, left: 0, position: 'absolute', right: 0 },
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
    // One Thing hero: the one question — what's today got? — as one big number.
    hero: { paddingBottom: 4, paddingTop: 20 },
    heroCount: {
      ...theme.textVariants.display,
      color: theme.colors.foreground,
      fontSize: 72,
      letterSpacing: -2,
      lineHeight: 78,
    },
    heroLabel: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground, marginTop: 2 },
    carriedRow: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 18,
      minHeight: 52,
      paddingVertical: 12,
    },
    carriedText: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground },
    carriedCount: { color: theme.colors.primary, fontWeight: '600' },
  }));

  const refreshControl = (
    <RefreshControl
      onRefresh={async () => {
        await refetch();
      }}
      refreshing={isRefetching}
    />
  );
  const open = (task: TaskListItem) => setDetailTaskId(task.id);
  const toggle = (task: TaskListItem) =>
    toggleTask({ completed: task.status !== 'completed', taskId: task.id });

  return (
    <View style={styles.container} testID="unscheduled-tasks-screen">
      {/* Fixed above the scroll view, not inside it: pull-to-refresh must spin
          below the title bar, and the bar must not scroll away. */}
      <View style={styles.header}>
        <RootHeader
          label={t.pages.tasks.title}
          search={{
            label: 'Search tasks',
            open: composerOpen,
            testID: 'tasks-search-button',
            onPress: () => setComposerOpen((open) => !open),
          }}
        />
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: composerHeight + restingInset + composerInset + 16 },
        ]}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        refreshControl={refreshControl}
        scrollIndicatorInsets={{ bottom: composerHeight + restingInset + composerInset }}
        showsVerticalScrollIndicator={false}
        testID="unscheduled-task-list"
      >
        {found ? (
          <>
            <View style={styles.foundChip}>
              <Chip
                icon="xmark"
                label={`${found.reply} · Show all`}
                onPress={() => setFound(null)}
                testID="tasks-found"
                tone="card"
              />
            </View>
            {foundTasks.map((task) => (
              <TaskRow
                fresh={freshIds.has(task.id)}
                item={task}
                key={task.id}
                onOpen={open}
                onToggle={toggle}
              />
            ))}
          </>
        ) : (
          <>
            {reminders.state.kind === 'ask' ? (
              <ImportPrompt
                busy={reminders.busy}
                count={reminders.state.count}
                onImport={reminders.importAll}
                onStartFresh={reminders.startFresh}
              />
            ) : null}

            {sections.today.length > 0 ? (
              <View style={styles.hero}>
                <Text style={styles.heroCount}>{sections.today.length}</Text>
                <Text style={styles.heroLabel}>to do today</Text>
              </View>
            ) : null}

            {sections.carriedOver.length > 0 ? (
              <>
                <Pressable
                  accessibilityLabel={`${sections.carriedOver.length} carried over`}
                  accessibilityRole="button"
                  onPress={() => setCarriedOpen((carried) => !carried)}
                  style={styles.carriedRow}
                  testID="tasks-carried-summary"
                >
                  <Text style={styles.carriedText}>
                    <Text style={styles.carriedCount}>{sections.carriedOver.length}</Text>
                    {' carried over'}
                  </Text>
                  <AppIcon
                    name={carriedOpen ? 'chevron.down' : 'chevron.right'}
                    size={16}
                    tintColor={mutedForeground}
                  />
                </Pressable>
                {carriedOpen
                  ? sections.carriedOver.map((task) => (
                      <TaskRow
                        fresh={freshIds.has(task.id)}
                        item={task}
                        key={task.id}
                        onOpen={open}
                        onToggle={toggle}
                      />
                    ))
                  : null}
              </>
            ) : null}

            {showToday ? (
              <>
                {sections.today.length === 0 ? <TaskSectionHeader title="Today" /> : null}
                {sections.today.length === 0 ? <TodayClearCard /> : null}
                {sections.today.map((task) => (
                  <TaskRow
                    fresh={freshIds.has(task.id)}
                    item={task}
                    key={task.id}
                    onOpen={open}
                    onToggle={toggle}
                  />
                ))}
              </>
            ) : null}

            {sections.upcoming.length > 0 ? (
              <>
                <TaskSectionHeader title="Upcoming" />
                {sections.upcoming.map((task) => (
                  <TaskRow
                    fresh={freshIds.has(task.id)}
                    item={task}
                    key={task.id}
                    onOpen={open}
                    onToggle={toggle}
                  />
                ))}
                {sections.moreThisWeek > 0 ? (
                  <Text style={styles.more}>{`+${sections.moreThisWeek} this week`}</Text>
                ) : null}
              </>
            ) : null}

            {isEmpty ? <Text style={styles.empty}>You have no open tasks.</Text> : null}

            {inboxCount > 0 ? (
              <View style={styles.inbox}>
                <InboxRow count={inboxCount} onPress={() => router.push('/tasks/place')} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
      <View pointerEvents="box-none" style={styles.dockFloat}>
        <ComposerDock restingInset={restingInset} testID="tasks-composer-dock">
          <View
            pointerEvents="box-none"
            onLayout={(event) => setComposerHeight(event.nativeEvent.layout.height)}
          >
            <ComposerReveal
              open={composerOpen}
              onOpen={() => setComposerOpen(true)}
              onClose={() => setComposerOpen(false)}
              openLabel="New task"
              testID="tasks-composer"
            >
              <TaskCommandBox
                autoFocus={add !== undefined}
                initialDraft={add}
                initialReply={carried?.reply}
                key={`${add ?? ''}:${carried?.key ?? 0}`}
                onChanged={(ids) => {
                  setFresh(ids);
                  if (ids.length > 0) {
                    setFound(null);
                  }
                }}
                onFound={(reply, matches) =>
                  setFound({ reply, ids: matches.map((task) => task.id) })
                }
                placeholder="Add, find, change or delete tasks…"
                suggestions={listSuggestions(openTitles)}
              />
            </ComposerReveal>
          </View>
        </ComposerDock>
      </View>
      <TaskDetailSheet
        onClose={() => setDetailTaskId(null)}
        onError={() => undefined}
        onMove={(moved) => {
          // One Modal at a time: let the detail sheet dismiss before the move
          // sheet presents, or iOS silently drops the second presentation.
          setDetailTaskId(null);
          setTimeout(() => setMovingTaskId(moved.id), 300);
        }}
        onTaskDeleted={(reply) => {
          setDetailTaskId(null);
          setCarried((previous) => ({ key: (previous?.key ?? 0) + 1, reply }));
          setComposerOpen(true);
        }}
        task={detailTask}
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
