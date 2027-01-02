import { formatCurrency } from '@hominem/utils';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert } from 'react-native';

import { dayLabel } from '~/components/tasks/task-time';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Column, Row } from '~/components/ui/layout';
import { DateRow, GroupRow, Hero, InputRow, RowGroup } from '~/components/ui/screen-kit';
import type { SuggestionActionKind } from '~/services/proactivity/proactivity-schema';
import {
  MAX_TASK_TITLE,
  useApplySuggestion,
  type TaskEdit,
} from '~/services/proactivity/use-suggestions';

import { findingStatus, suggestedDueDate, totalCharged, type Finding } from './suggestions-model';

// The overview sends these amounts without a currency; the web app reads them as pounds too.
const formatCharge = (amount: number) => formatCurrency(amount, 'GBP');

function ChargesReview({ charges }: { charges: Extract<Finding, { kind: 'propose' }>['charges'] }) {
  const rows = charges.map((charge) => {
    const count = charge.charges > 1 ? `${charge.charges} charges` : undefined;
    const amount = formatCharge(charge.amount);
    return (
      <Row
        accessible
        accessibilityLabel={[charge.merchant, count, amount].filter(Boolean).join(', ')}
        align="center"
        gap={12}
        key={charge.merchant}
        minHeight={52}
        paddingHorizontal={14}
        paddingVertical={8}
      >
        <Column fill gap={1} minWidth={0}>
          <AppText>{charge.merchant}</AppText>
          {count ? (
            <AppText tone="mutedForeground" variant="footnote">
              {count}
            </AppText>
          ) : null}
        </Column>
        <AppText variant="numeric">{amount}</AppText>
      </Row>
    );
  });
  return (
    <RowGroup testID="suggestion-charges" title="Charges">
      {rows}
      {charges.length > 1 ? (
        <GroupRow
          key="total"
          title="Total"
          trailing={<AppText variant="numeric">{formatCharge(totalCharged(charges))}</AppText>}
        />
      ) : null}
    </RowGroup>
  );
}

function Answers({
  acceptLabel,
  onAccept,
  onSnooze,
  pending,
}: {
  acceptLabel: string;
  onAccept: () => void;
  onSnooze: () => void;
  pending: SuggestionActionKind | null;
}) {
  return (
    <Row gap={10}>
      <Column fill>
        <Button
          disabled={pending !== null}
          label="Not now"
          loading={pending === 'finding.snooze'}
          onPress={onSnooze}
          testID="suggestion-snooze"
          variant="secondary"
        />
      </Column>
      <Column fill>
        <Button
          disabled={pending !== null}
          label={acceptLabel}
          loading={pending !== null && pending !== 'finding.snooze'}
          onPress={onAccept}
          testID="suggestion-accept"
        />
      </Column>
    </Row>
  );
}

function TaskReview({
  dueAt,
  onDueChange,
  onTitleChange,
  title,
}: {
  dueAt: Date | null;
  onDueChange: (dueAt: Date | null) => void;
  onTitleChange: (title: string) => void;
  title: string;
}) {
  const [today] = useState(() => new Date());
  return (
    <RowGroup title="Task">
      <InputRow
        accessibilityLabel="Task"
        maxLength={MAX_TASK_TITLE}
        multiline
        onChangeText={onTitleChange}
        placeholder="Task"
        testID="suggestion-task-title"
        value={title}
      />
      <DateRow
        label="Due"
        minimumDate={today}
        onChange={onDueChange}
        testID="suggestion-task-due"
        value={dueAt}
      />
    </RowGroup>
  );
}

/** One goal's finding with what can be done about it, which is nothing when the goal is on track. */
export function SuggestionCard({
  finding,
  onAnswered,
}: {
  finding: Finding;
  onAnswered?: () => void;
}) {
  const apply = useApplySuggestion();
  const [suggestedDue] = useState(suggestedDueDate);
  const [dueAt, setDueAt] = useState<Date | null>(suggestedDue);
  const suggestedTitle = finding.kind === 'propose' ? finding.nextStep : '';
  const [title, setTitle] = useState(suggestedTitle);
  const pending = apply.isPending ? apply.variables.kind : null;

  async function answer(kind: SuggestionActionKind, taskEdit?: TaskEdit) {
    try {
      const { edited } = await apply.mutateAsync({
        goalId: finding.goalId,
        kind,
        triggerId: finding.triggerId,
        ...(taskEdit ? { taskEdit } : {}),
        ...(kind === 'finding.snooze' && finding.expiredSnoozeId
          ? { expiredSnoozeId: finding.expiredSnoozeId }
          : {}),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (!edited) {
        Alert.alert('Task added without your changes', 'Edit it in Tasks.');
      }
      onAnswered?.();
    } catch (error) {
      Alert.alert('Could not save', error instanceof Error ? error.message : undefined);
    }
  }

  function addTask() {
    const trimmed = title.trim();
    const edit: TaskEdit = {
      ...(trimmed && trimmed !== suggestedTitle ? { title: trimmed } : {}),
      ...(dueAt?.getTime() === suggestedDue.getTime()
        ? {}
        : { dueAt: dueAt?.toISOString() ?? null }),
    };
    void answer('task.create', Object.keys(edit).length > 0 ? edit : undefined);
  }

  const proposal = finding.kind === 'propose' ? finding : null;
  return (
    <Column gap={18} testID={`suggestion-${finding.goalId}`}>
      <Hero
        overline={proposal ? finding.goalTitle : findingStatus(finding)}
        sub={finding.reason}
        value={proposal ? proposal.summary : finding.goalTitle}
      />
      {proposal && !finding.action ? (
        <TaskReview dueAt={dueAt} onDueChange={setDueAt} onTitleChange={setTitle} title={title} />
      ) : null}
      {proposal && proposal.charges.length > 0 ? (
        <ChargesReview charges={proposal.charges} />
      ) : null}
      {finding.kind === 'defer' ? (
        <RowGroup>
          <GroupRow
            title="Next check"
            trailing={
              <AppText tone="mutedForeground" variant="subhead">
                {dayLabel(finding.nextCheckAt)}
              </AppText>
            }
          />
        </RowGroup>
      ) : null}
      {finding.kind === 'quiet' || finding.action ? null : (
        <Answers
          acceptLabel={proposal ? 'Add task' : 'Pause goal'}
          onAccept={() => {
            if (proposal) {
              addTask();
            } else {
              void answer('goal.pause');
            }
          }}
          onSnooze={() => {
            void answer('finding.snooze');
          }}
          pending={pending}
        />
      )}
    </Column>
  );
}
