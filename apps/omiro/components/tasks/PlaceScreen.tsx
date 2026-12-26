import DateTimePicker from '@expo/ui/community/datetime-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { useCreateNote } from '~/services/notes/use-create-note';
import type { TaskListItem } from '~/services/tasks/task-types';
import { useTaskDelete } from '~/services/tasks/use-task-delete';
import { useTaskUpdate } from '~/services/tasks/use-task-update';
import { useTasksQuery } from '~/services/tasks/use-tasks-query';

import { ageLabel, getInboxTasks, isStale, placeOptions, taskAgeDays } from './task-time';

export function PlaceScreen() {
  const router = useRouter();
  const { foreground, primary, destructive } = useAppTheme().colors;
  const { data: tasks = [] } = useTasksQuery();
  const update = useTaskUpdate();
  const remove = useTaskDelete();
  const createNote = useCreateNote();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [today, setToday] = useState(() => new Date());
  const { bottom } = useSafeAreaInsets();

  const inbox = getInboxTasks(tasks);
  const skippedIds = new Set(skipped);
  const queue = inbox.filter((task) => !skippedIds.has(task.id));
  const current = queue[0] ?? null;
  const position = inbox.length - queue.length + 1;

  const styles = useStyles((theme) => ({
    content: { gap: 14, padding: 16, paddingBottom: bottom + 16 },
    counter: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 4,
      paddingTop: 10,
    },
    counterLabel: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
    },
    card: {
      backgroundColor: theme.colors.card,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii['2xl'],
      gap: 18,
      paddingHorizontal: 20,
      paddingVertical: 22,
    },
    meta: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground, marginTop: 6 },
    question: { ...theme.textVariants.headline, color: theme.colors.foreground, marginBottom: 10 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.pill,
      flexDirection: 'row',
      gap: 6,
      height: 44,
      paddingHorizontal: 16,
    },
    chipPick: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.primary,
      borderWidth: 2,
    },
    picker: { alignItems: 'flex-start', marginTop: 12 },
    divider: { backgroundColor: theme.colors.border, height: 1 },
    action: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 },
    tile: {
      alignItems: 'center',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.lg,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    tileNote: { backgroundColor: theme.colors.muted },
    tileDrop: { backgroundColor: theme.colors.destructiveSubtle },
    later: {
      ...theme.textVariants.callout,
      color: theme.colors.mutedForeground,
      fontWeight: '600',
      paddingVertical: 6,
      textAlign: 'center',
    },
  }));

  const placeOn = (task: TaskListItem, date: Date) => {
    setPicking(false);
    update.mutate({ taskId: task.id, patch: { dueAt: date.toISOString() } });
  };

  const makeNote = async (task: TaskListItem) => {
    try {
      await createNote.mutateAsync({
        text: task.notes ? `${task.title}\n\n${task.notes}` : task.title,
        title: task.title,
      });
      remove.mutate(task.id);
    } catch {
      Alert.alert('Could not make a note', 'Try again when you are back online.');
    }
  };

  if (!current) {
    return (
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        testID="place-screen"
      >
        <View style={styles.card}>
          <AppText variant="title2">All placed</AppText>
          <AppText variant="callout" tone="mutedForeground">
            {skipped.length > 0
              ? 'The rest can wait. They will be here next time.'
              : 'Nothing is waiting for a day.'}
          </AppText>
          <Button label="Done" onPress={() => router.back()} size="lg" testID="place-done" />
        </View>
      </ScrollView>
    );
  }

  const age = taskAgeDays(current);
  const meta = isStale(current) ? `Still want this? ${ageLabel(age)}` : ageLabel(age);
  const options = placeOptions();

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      testID="place-screen"
    >
      <View style={styles.counter}>
        <Text style={styles.counterLabel}>To place</Text>
        <AppText
          variant="footnote"
          tone="mutedForeground"
        >{`${position} of ${inbox.length}`}</AppText>
      </View>
      <View style={styles.card}>
        <View>
          <AppText variant="title1">{current.title}</AppText>
          <Text style={styles.meta} testID="place-meta">
            {meta}
          </Text>
        </View>
        <View>
          <Text style={styles.question}>When?</Text>
          <View style={styles.chips}>
            {options.map((option) => (
              <Pressable
                accessibilityRole="button"
                key={option.key}
                onPress={() => placeOn(current, option.date)}
                style={styles.chip}
                testID={`place-${option.key}`}
              >
                <AppText variant="chip">{option.label}</AppText>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (!picking) {
                  setToday(new Date());
                }
                setPicking((open) => !open);
              }}
              style={[styles.chip, styles.chipPick]}
              testID="place-pick"
            >
              <AppIcon name="calendar" size={18} tintColor={primary} />
              <AppText variant="chip" tone="primaryText">
                Pick a date
              </AppText>
            </Pressable>
          </View>
          {picking ? (
            <View style={styles.picker}>
              <DateTimePicker
                display="inline"
                minimumDate={today}
                mode="date"
                onValueChange={(_, date) => placeOn(current, new Date(date.setHours(0, 0, 0, 0)))}
                testID="place-date-picker"
                value={today}
              />
            </View>
          ) : null}
        </View>
        <View style={styles.divider} />
        <Pressable
          accessibilityRole="button"
          onPress={() => makeNote(current)}
          style={styles.action}
          testID="place-note"
        >
          <View style={[styles.tile, styles.tileNote]}>
            <AppIcon name="doc.text" size={20} tintColor={foreground} />
          </View>
          <AppText variant="headline">Make it a note</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => remove.mutate(current.id)}
          style={styles.action}
          testID="place-drop"
        >
          <View style={[styles.tile, styles.tileDrop]}>
            <AppIcon name="trash" size={20} tintColor={destructive} />
          </View>
          <AppText variant="headline" tone="destructive">
            Drop
          </AppText>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setPicking(false);
          setSkipped((ids) => [...ids, current.id]);
        }}
        testID="place-later"
      >
        <Text style={styles.later}>Decide later</Text>
      </Pressable>
    </ScrollView>
  );
}
