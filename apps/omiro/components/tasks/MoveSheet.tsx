import DateTimePicker from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { AppText } from '~/components/ui/app-text';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import AppIcon from '~/components/ui/icon';
import type { TaskListItem } from '~/services/tasks/task-types';

import { moveOptions } from './task-time';

interface MoveSheetProps {
  task: TaskListItem | null;
  onClose: () => void;
  onMove: (task: TaskListItem, date: Date) => void;
}

export function MoveSheet({ task, onClose, onMove }: MoveSheetProps) {
  const { primary, mutedForeground } = useAppTheme().colors;
  const [picking, setPicking] = useState(false);
  const [lastTask, setLastTask] = useState<TaskListItem | null>(null);
  const [today, setToday] = useState(() => new Date());
  if (task && task !== lastTask) {
    setLastTask(task);
    setPicking(false);
  }
  const shown = task ?? lastTask;
  const styles = useStyles((theme) => ({
    title: { paddingBottom: 6, textAlign: 'center' },
    row: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: 14,
      minHeight: 54,
    },
    lastRow: { borderBottomWidth: 0 },
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      borderCurve: 'continuous',
      borderRadius: borderRadii.md,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    tilePick: { backgroundColor: theme.colors.accent },
    label: { flex: 1 },
    pickLabel: { flex: 1 },
    detail: { fontWeight: '600' },
    picker: { alignItems: 'center', paddingTop: 8 },
  }));

  const move = (date: Date) => {
    if (shown) {
      onMove(shown, date);
    }
  };

  return (
    <BottomSheet onClose={onClose} testID="move-sheet" visible={task !== null}>
      <View>
        <AppText variant="title2" style={styles.title}>
          Move to
        </AppText>
        {moveOptions().map((option) => (
          <Pressable
            accessibilityRole="button"
            key={option.key}
            onPress={() => move(option.date)}
            style={styles.row}
            testID={`move-${option.key}`}
          >
            <View style={styles.tile}>
              <AppIcon name="calendar" size={20} tintColor={mutedForeground} />
            </View>
            <AppText variant="headline" style={styles.label}>
              {option.label}
            </AppText>
            <AppText variant="footnote" tone="mutedForeground" style={styles.detail}>
              {option.detail}
            </AppText>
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
          style={[styles.row, styles.lastRow]}
          testID="move-pick"
        >
          <View style={[styles.tile, styles.tilePick]}>
            <AppIcon name="calendar" size={20} tintColor={primary} />
          </View>
          <AppText variant="headline" tone="primaryText" style={styles.pickLabel}>
            Pick a date
          </AppText>
        </Pressable>
        {picking ? (
          <View style={styles.picker}>
            <DateTimePicker
              display="inline"
              minimumDate={today}
              mode="date"
              onValueChange={(_, date) => move(new Date(date.setHours(0, 0, 0, 0)))}
              testID="move-date-picker"
              value={today}
            />
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}
