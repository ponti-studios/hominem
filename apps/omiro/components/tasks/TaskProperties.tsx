import DateTimePicker from '@expo/ui/community/datetime-picker';
import { formatDue, formatLength, formatSchedule, isOverdue } from '@hominem/rpc/task-when';
import { useState, type ReactNode } from 'react';
import { Keyboard, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Chip } from '~/components/ui/chip';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Row } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { ChoiceRow, RowGroup } from '~/components/ui/screen-kit';
import type { TaskPatch } from '~/services/tasks/sync/task-service';
import {
  slotPatch,
  taskDurationMinutes,
  type TaskListItem,
  type TaskPriority,
} from '~/services/tasks/task-types';

import { isDateOnly, moveToDayPatch, nextHour, placeOptions } from './task-time';
import { TaskLocationField } from './TaskLocationField';

const LENGTHS = [15, 30, 45, 60, 90, 120];
const DEFAULT_LENGTH = 60;
const MORNING = 9;

const PRIORITIES: { label: string; value: TaskPriority }[] = [
  { label: 'High', value: 'high' },
  { label: 'Medium', value: 'medium' },
  { label: 'Low', value: 'low' },
];

type Property = 'due' | 'location' | 'schedule';
type Save = (patch: TaskPatch) => Promise<boolean>;

/** A property that reads as one line and opens its controls underneath. */
function PropertyRow({
  alert = false,
  children,
  label,
  onToggle,
  open,
  testID,
  value,
}: {
  alert?: boolean;
  children: ReactNode;
  label: string;
  onToggle: () => void;
  open: boolean;
  testID: string;
  value: string | null;
}) {
  const { tertiary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    value: { flex: 1, textAlign: 'right' },
    panel: { gap: 12, paddingBottom: 14, paddingHorizontal: 14, paddingTop: 2 },
  }));
  return (
    <View>
      <PressableRow
        accessibilityLabel={`${label}, ${value ?? 'None'}`}
        accessibilityState={{ expanded: open }}
        align="center"
        gap={12}
        minHeight={52}
        onPress={onToggle}
        paddingHorizontal={14}
        paddingVertical={8}
        row
        testID={testID}
      >
        <AppText>{label}</AppText>
        <AppText
          numberOfLines={2}
          style={styles.value}
          tone={alert ? 'destructiveText' : 'mutedForeground'}
          variant="subhead"
        >
          {/* Open, the controls below already show it. */}
          {open ? null : (value ?? 'None')}
        </AppText>
        <AppIcon name={open ? 'chevron.down' : 'chevron.right'} size={13} tintColor={tertiary} />
      </PressableRow>
      {open ? <View style={styles.panel}>{children}</View> : null}
    </View>
  );
}

/** The days people usually mean, then a way back to none. */
function DayChips({
  onClear,
  onPick,
  selected,
  testID,
}: {
  onClear: (() => void) | null;
  onPick: (day: Date) => void;
  selected: string | null;
  testID: string;
}) {
  const day = selected ? new Date(selected).toDateString() : null;
  return (
    <Row gap={8} wrap>
      {placeOptions().map((option) => (
        <Chip
          key={option.key}
          label={option.label}
          onPress={() => onPick(option.date)}
          testID={`${testID}-${option.key}`}
          tone={option.date.toDateString() === day ? 'selected' : 'tonal'}
        />
      ))}
      {onClear ? (
        <Chip label="None" onPress={onClear} testID={`${testID}-clear`} tone="outline" />
      ) : null}
    </Row>
  );
}

function DuePanel({ save, task }: { save: Save; task: TaskListItem }) {
  const { dueAt } = task;
  const timed = dueAt !== null && !isDateOnly(dueAt);
  const setDue = (next: Date | null) => {
    void save({ dueAt: next ? next.toISOString() : null });
  };
  const setDay = (day: Date) => {
    void save(moveToDayPatch({ dueAt, durationMinutes: null, endAt: null, startAt: null }, day));
  };
  return (
    <>
      <DayChips
        onClear={dueAt ? () => setDue(null) : null}
        onPick={setDay}
        selected={dueAt}
        testID="task-due"
      />
      {dueAt ? (
        <Row align="center" gap={8} wrap>
          <DateTimePicker
            display="compact"
            mode="date"
            onValueChange={(_, day) => setDay(day)}
            testID="task-due-date"
            value={new Date(dueAt)}
          />
          {timed ? (
            <>
              <DateTimePicker
                display="compact"
                mode="time"
                onValueChange={(_, time) => setDue(time)}
                testID="task-due-time"
                value={new Date(dueAt)}
              />
              <IconButton
                accessibilityLabel="Remove time"
                onPress={() => setDue(new Date(new Date(dueAt).setHours(0, 0, 0, 0)))}
                size="md"
                testID="task-due-time-clear"
                variant="plain"
              >
                <AppIcon name="xmark" size={14} />
              </IconButton>
            </>
          ) : (
            <Chip
              icon="clock"
              label="Time"
              onPress={() => setDue(new Date(new Date(dueAt).setHours(MORNING, 0, 0, 0)))}
              testID="task-due-time-add"
            />
          )}
        </Row>
      ) : null}
    </>
  );
}

function SchedulePanel({ save, task }: { save: Save; task: TaskListItem }) {
  const { startAt } = task;
  const length = taskDurationMinutes(task);
  const lengths = length && !LENGTHS.includes(length) ? [...LENGTHS, length] : LENGTHS;

  function pickDay(day: Date) {
    if (startAt) {
      void save(moveToDayPatch(task, day));
      return;
    }
    const next = nextHour();
    const start = new Date(day);
    start.setHours(MORNING);
    void save(
      slotPatch(
        task,
        day.toDateString() === next.toDateString() ? next : start,
        length ?? DEFAULT_LENGTH,
      ),
    );
  }

  return (
    <>
      <DayChips
        onClear={
          startAt || length
            ? () => {
                void save({ durationMinutes: null, endAt: null, startAt: null });
              }
            : null
        }
        onPick={pickDay}
        selected={startAt}
        testID="task-schedule"
      />
      {startAt ? (
        <Row>
          <DateTimePicker
            display="compact"
            mode="datetime"
            onValueChange={(_, start) => {
              void save(slotPatch(task, start, length ?? DEFAULT_LENGTH));
            }}
            testID="task-schedule-start"
            value={new Date(startAt)}
          />
        </Row>
      ) : null}
      <Row gap={8} wrap>
        {lengths.map((minutes) => (
          <Chip
            key={minutes}
            label={formatLength(minutes)}
            onPress={() => {
              void save(
                startAt
                  ? slotPatch(task, new Date(startAt), minutes)
                  : { durationMinutes: minutes },
              );
            }}
            testID={`task-length-${minutes}`}
            tone={minutes === length ? 'selected' : 'tonal'}
          />
        ))}
      </Row>
    </>
  );
}

function scheduleValue(task: TaskListItem) {
  if (task.startAt) {
    return formatSchedule(task.startAt, task.endAt);
  }
  return task.durationMinutes ? formatLength(task.durationMinutes) : null;
}

export function TaskProperties({
  onError,
  save,
  task,
}: {
  onError: () => void;
  save: Save;
  task: TaskListItem;
}) {
  const [open, setOpen] = useState<Property | null>(null);
  const toggle = (property: Property) => {
    Keyboard.dismiss();
    setOpen((current) => (current === property ? null : property));
  };
  return (
    <RowGroup testID="task-properties">
      <PropertyRow
        alert={task.status !== 'completed' && task.dueAt !== null && isOverdue(task.dueAt)}
        label="Due"
        onToggle={() => toggle('due')}
        open={open === 'due'}
        testID="task-due"
        value={task.dueAt ? formatDue(task.dueAt) : null}
      >
        <DuePanel save={save} task={task} />
      </PropertyRow>
      <PropertyRow
        label="Scheduled"
        onToggle={() => toggle('schedule')}
        open={open === 'schedule'}
        testID="task-schedule"
        value={scheduleValue(task)}
      >
        <SchedulePanel save={save} task={task} />
      </PropertyRow>
      <ChoiceRow
        label="Priority"
        onChange={(priority) => {
          void save({ priority });
        }}
        options={PRIORITIES}
        testID="task-priority"
        value={task.priority}
      />
      <PropertyRow
        label="Location"
        onToggle={() => toggle('location')}
        open={open === 'location'}
        testID="task-location"
        value={task.location}
      >
        <TaskLocationField
          onError={onError}
          onSave={(location) => save({ location: location || null })}
          value={task.location ?? ''}
        />
      </PropertyRow>
    </RowGroup>
  );
}
