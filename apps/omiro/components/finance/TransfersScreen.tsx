import * as Haptics from 'expo-haptics';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { EmptyState } from '~/components/ui/EmptyState';
import { Column, Row } from '~/components/ui/layout';
import {
  AppScreen,
  GroupRow,
  HeaderAction,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import type { TransferPair } from '~/services/finance/finance-schema';
import {
  useAnswerTransfer,
  useTransferPairs,
  type TransferAnswer,
} from '~/services/finance/use-transfers';
import { getFinanceTransactionRoute } from '~/services/navigation/routes';

import { formatFinanceMoney, formatShortDay } from './finance-format';

function Leg({ leg }: { leg: TransferPair['from'] }) {
  const router = useRouter();
  const details = [formatShortDay(leg.postedOn), leg.description?.trim()]
    .filter(Boolean)
    .join(' · ');
  const amount = formatFinanceMoney(leg.amount, leg.currencyCode);
  return (
    <GroupRow
      accessibilityLabel={`${leg.accountName}, ${details}, ${amount}`}
      onPress={() => router.push(getFinanceTransactionRoute(leg.transactionId))}
      subtitle={details}
      testID={`transfer-leg-${leg.transactionId}`}
      title={leg.accountName}
      trailing={
        <AppText tone={leg.amount < 0 ? 'foreground' : 'success'} variant="numeric">
          {amount}
        </AppText>
      }
    />
  );
}

function PairGroup({
  disabled,
  onAnswer,
  pair,
}: {
  disabled: boolean;
  onAnswer: (linked: boolean) => void;
  pair: TransferPair;
}) {
  const id = pair.from.transactionId;
  return (
    <RowGroup testID={`transfer-pair-${id}`}>
      <Leg leg={pair.from} />
      <Leg leg={pair.to} />
      <Row gap={8} padding={10}>
        <Column fill>
          <Button
            disabled={disabled}
            label="Not a transfer"
            onPress={() => onAnswer(false)}
            size="sm"
            testID={`transfer-dismiss-${id}`}
            variant="secondary"
          />
        </Column>
        <Column fill>
          <Button
            disabled={disabled}
            label="Link"
            onPress={() => onAnswer(true)}
            size="sm"
            testID={`transfer-link-${id}`}
          />
        </Column>
      </Row>
    </RowGroup>
  );
}

/** Money between the person's own accounts shows up twice. Linking both sides takes it out of totals. */
export function TransfersScreen() {
  const { data: pairs, isError, isRefetching, refetch } = useTransferPairs();
  const answer = useAnswerTransfer();
  const [last, setLast] = useState<TransferAnswer | null>(null);

  const say = (next: TransferAnswer) =>
    answer.mutate(next, {
      onSuccess: () => {
        void Haptics.selectionAsync();
        setLast(next.undo ? null : next);
      },
      onError: (error) => Alert.alert('Could not save', error.message),
    });

  return (
    <AppScreen
      onRefresh={() => {
        void refetch();
      }}
      refreshing={isRefetching && !answer.isPending}
      testID="transfers-screen"
    >
      <Stack.Screen
        options={{
          headerRight: last
            ? () => (
                <HeaderAction
                  icon="arrow.uturn.backward"
                  label="Undo"
                  onPress={() => say({ ...last, undo: true })}
                  testID="transfers-undo"
                />
              )
            : undefined,
        }}
      />
      {pairs ? null : (
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Transfers unavailable"
        />
      )}
      {pairs?.length === 0 ? (
        <Column paddingTop={80}>
          <EmptyState icon="checkmark.circle" title="Nothing to check" />
        </Column>
      ) : null}
      {pairs?.map((pair) => (
        <PairGroup
          disabled={answer.isPending}
          key={pair.from.transactionId}
          onAnswer={(linked) => say({ linked, pair })}
          pair={pair}
        />
      ))}
    </AppScreen>
  );
}
