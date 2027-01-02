import * as Linking from 'expo-linking';
import { Stack, usePreventRemove, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert } from 'react-native';

import { toDayInput, visitDayToLocal, webUrl } from '~/components/places/places-format';
import { confirmRemoval } from '~/components/places/prompts';
import { useAppTheme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon from '~/components/ui/icon';
import { Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import {
  AppScreen,
  DateRow,
  GroupRow,
  HeaderAction,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';

/** The pull-to-refresh spinner belongs to a pull, not to the quiet refresh after every save. */
export function usePullRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    onRefresh: () => {
      setRefreshing(true);
      void refetch().finally(() => setRefreshing(false));
    },
    refreshing,
  };
}

/** A row that shows one value and edits it when tapped. */
export function ValueRow({
  label,
  onPress,
  testID,
  value,
}: {
  label: string;
  onPress: () => void;
  testID: string;
  value: string | null | undefined;
}) {
  return (
    <GroupRow
      accessibilityLabel={`${label}, ${value || 'Add'}`}
      onPress={onPress}
      testID={testID}
      title={label}
      trailing={
        <AppText
          numberOfLines={1}
          style={{ maxWidth: '65%' }}
          tone={value ? 'mutedForeground' : 'tertiary'}
          variant="subhead"
        >
          {value || 'Add'}
        </AppText>
      }
    />
  );
}

/** A fact with nothing to change. Wraps, because an address or a place can be long. */
export function FactRow({
  label,
  numeric = false,
  testID,
  value,
}: {
  label: string;
  numeric?: boolean;
  testID?: string;
  value: string;
}) {
  return (
    <Column
      accessible
      accessibilityLabel={`${label}, ${value}`}
      align="baseline"
      gap={12}
      justify="space-between"
      minHeight={52}
      paddingHorizontal={14}
      paddingVertical={14}
      row
      testID={testID}
    >
      <AppText>{label}</AppText>
      <AppText
        numeric={numeric}
        style={{ flexShrink: 1 }}
        textAlign="right"
        tone="mutedForeground"
        variant="subhead"
      >
        {value}
      </AppText>
    </Column>
  );
}

export function LinkRow({ label, testID, url }: { label: string; testID: string; url: string }) {
  const address = url.startsWith('tel:') ? url : webUrl(url);
  return (
    <GroupRow
      accessibilityLabel={`${label}, opens link`}
      onPress={
        address
          ? () => {
              void Linking.openURL(address).catch(() => Alert.alert('Could not open this link'));
            }
          : undefined
      }
      testID={testID}
      title={label}
      trailingIcon={address ? 'external' : undefined}
    />
  );
}

export function Prose({ children, title }: { children: string | null; title?: string }) {
  return children ? (
    <RowGroup title={title}>
      <AppText padding={14} selectable>
        {children}
      </AppText>
    </RowGroup>
  ) : null;
}

function DeleteRow({
  label,
  message,
  onDelete,
  testID,
}: {
  label: string;
  message?: string;
  onDelete: () => void;
  testID: string;
}) {
  const { destructiveText } = useAppTheme().colors;
  return (
    <RowGroup>
      <PressableRow
        accessibilityLabel={label}
        align="center"
        gap={12}
        minHeight={52}
        onPress={() => confirmRemoval(`${label}?`, onDelete, { action: 'Delete', message })}
        paddingHorizontal={14}
        row
        testID={testID}
      >
        <AppIcon name="trash" size={18} tintColor={destructiveText} />
        <AppText tone="destructiveText">{label}</AppText>
      </PressableRow>
    </RowGroup>
  );
}

/** What was typed so far, and whether it differs from where it started. */
export function useDraft<T extends object>(initial: T) {
  const [start] = useState(initial);
  const [draft, setDraft] = useState(initial);
  return {
    dirty: JSON.stringify(draft) !== JSON.stringify(start),
    draft,
    merge: (changes: Partial<T>) => setDraft((current) => ({ ...current, ...changes })),
    set: <K extends keyof T>(key: K, value: T[K]) =>
      setDraft((current) => ({ ...current, [key]: value })),
  };
}

const toDate = (day: string | null) => (day ? visitDayToLocal(day) : null);
const toDay = (date: Date | null) => (date ? toDayInput(date) : null);

/** A day on its own row, kept as the `YYYY-MM-DD` the API uses. */
export function DayRow({
  label,
  min = null,
  onChange,
  testID,
  value,
}: {
  label: string;
  min?: string | null;
  onChange: (day: string | null) => void;
  testID: string;
  value: string | null;
}) {
  return (
    <DateRow
      label={label}
      minimumDate={toDate(min) ?? undefined}
      onChange={(date) => onChange(toDay(date))}
      testID={testID}
      value={toDate(value)}
    />
  );
}

/** Start and end days. Moving the start past the end brings the end along. */
export function PeriodRows({
  endDate,
  onChange,
  ongoing = false,
  startDate,
  testID,
}: {
  endDate: string | null;
  onChange: (period: { endDate: string | null; startDate: string | null }) => void;
  /** Hides the end of something that has none yet. */
  ongoing?: boolean;
  startDate: string | null;
  testID: string;
}) {
  return (
    <>
      <DayRow
        label="Start"
        onChange={(start) =>
          onChange({
            endDate: start && endDate && endDate < start ? start : endDate,
            startDate: start,
          })
        }
        testID={`${testID}-start`}
        value={startDate}
      />
      {ongoing ? null : (
        <DayRow
          label="End"
          min={startDate}
          onChange={(end) => onChange({ endDate: end, startDate })}
          testID={`${testID}-end`}
          value={endDate}
        />
      )}
    </>
  );
}

interface Write<Input> {
  isPending: boolean;
  mutate: (
    input: Input,
    options: { onError: (error: Error) => void; onSuccess: () => void },
  ) => void;
}

/**
 * A form with Save in its header. It stays open holding what was typed when a save fails, and asks
 * before throwing changes away.
 */
export function EditorScreen<Input>({
  children,
  dirty,
  input,
  remove,
  save,
  testID,
  title,
}: {
  children: ReactNode;
  dirty: boolean;
  /** What Save sends, or null while something required is missing. */
  input: Input | null;
  /** Left out for a new record. */
  remove?: {
    /** Where to land, when the screen behind shows the deleted record. */
    dismissTo?: string;
    id: string;
    label: string;
    message?: string;
    write: Write<string>;
  };
  save: Write<Input>;
  testID: string;
  title: string;
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const allowLeaving = usePreventRemove(dirty && !leaving, ({ repeat }) =>
    Alert.alert('Discard changes?', undefined, [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          repeat();
        },
      },
    ]),
  );
  const leave = (go: () => void) => {
    setLeaving(true);
    allowLeaving();
    go();
  };
  const ready = input !== null && dirty && !save.isPending && !remove?.write.isPending;

  return (
    <AppScreen testID={testID}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              disabled={!ready}
              icon="checkmark"
              label="Save"
              onPress={() => {
                if (input !== null) {
                  save.mutate(input, {
                    onError: (error) => Alert.alert('Not saved', error.message),
                    onSuccess: () => leave(() => router.back()),
                  });
                }
              }}
              testID={`${testID}-save`}
            />
          ),
          title,
        }}
      />
      {children}
      {remove ? (
        <DeleteRow
          label={remove.label}
          message={remove.message}
          onDelete={() =>
            remove.write.mutate(remove.id, {
              onError: (error) => Alert.alert('Not deleted', error.message),
              onSuccess: () =>
                leave(() => {
                  if (remove.dismissTo) {
                    router.dismissTo(remove.dismissTo);
                  } else {
                    router.back();
                  }
                }),
            })
          }
          testID={`${testID}-delete`}
        />
      ) : null}
    </AppScreen>
  );
}

interface Loaded<T> {
  data: T | undefined;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

/** Waits for a record before its screen starts, so a form never begins empty and then fills in. */
export function WithRecord<T>({
  children,
  missing,
  query,
}: {
  children: (record: NonNullable<T>) => ReactNode;
  missing: string;
  query: Loaded<T>;
}) {
  // Kept once read: a deleted record leaves the cache while its screen is still sliding away.
  const [record, setRecord] = useState(query.data);
  if (query.data && query.data !== record) {
    setRecord(query.data);
  }
  if (record) {
    return children(record);
  }
  return (
    <AppScreen>
      {query.data === undefined ? (
        <ScreenStatus
          error={query.isError}
          onRetry={() => {
            void query.refetch();
          }}
          title={missing}
        />
      ) : (
        <EmptyState title={missing} />
      )}
    </AppScreen>
  );
}

/** One record out of a list that is already on screen behind its editor. Null when it is gone. */
export function findRecord<T extends { id: string }>(
  query: Loaded<T[]>,
  id: string | undefined,
): Loaded<T | null> {
  return {
    data: query.data && (query.data.find((item) => item.id === id) ?? null),
    isError: query.isError,
    refetch: query.refetch,
  };
}
