import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { GroupSegment } from '~/components/ui/group-segment';
import AppIcon from '~/components/ui/icon';
import { Column, Row } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import type { FinanceTransaction } from '~/services/finance/finance-schema';

import { formatFinanceMoney } from './finance-format';
import { transactionTitle } from './transactions-model';

interface TransactionRowProps {
  caption: string;
  first: boolean;
  last: boolean;
  onPress: (transaction: FinanceTransaction) => void;
  onSelect?: (transaction: FinanceTransaction) => void;
  /** Left out when rows are not being selected. */
  selected?: boolean;
  transaction: FinanceTransaction;
}

export function TransactionRow({
  caption,
  first,
  last,
  onPress,
  onSelect,
  selected,
  transaction,
}: TransactionRowProps) {
  const { primary, tertiary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    title: { flex: 1, minWidth: 0 },
    amount: { flexShrink: 0 },
    excluded: { textDecorationLine: 'line-through' },
  }));
  const title = transactionTitle(transaction);
  const amount = formatFinanceMoney(transaction.amount, transaction.currencyCode);
  const { excluded, pending } = transaction;
  const details = [caption, pending ? 'Pending' : '', excluded ? 'Excluded' : ''].filter(Boolean);
  return (
    <GroupSegment first={first} last={last}>
      <PressableRow
        accessibilityActions={onSelect ? [{ label: 'Select', name: 'select' }] : undefined}
        accessibilityLabel={[title, ...details, amount].join(', ')}
        accessibilityState={selected === undefined ? undefined : { selected }}
        align="center"
        gap={12}
        onAccessibilityAction={() => onSelect?.(transaction)}
        onLongPress={onSelect ? () => onSelect(transaction) : undefined}
        onPress={() => onPress(transaction)}
        paddingHorizontal={14}
        paddingVertical={12}
        row
        testID={`finance-transaction-row-${transaction.id}`}
      >
        {selected === undefined ? null : (
          <AppIcon
            name={selected ? 'checkmark.circle' : 'circle'}
            size={22}
            tintColor={selected ? primary : tertiary}
          />
        )}
        <Column fill gap={3} minWidth={0}>
          <Row align="flex-start" gap={12} justify="space-between">
            <AppText numberOfLines={1} style={styles.title} variant="body">
              {title}
            </AppText>
            <AppText
              style={[styles.amount, excluded ? styles.excluded : null]}
              tone={
                excluded ? 'mutedForeground' : transaction.amount < 0 ? 'foreground' : 'success'
              }
              variant="numeric"
            >
              {amount}
            </AppText>
          </Row>
          <AppText numberOfLines={1} tone="mutedForeground" variant="caption2">
            {details.join(' · ')}
          </AppText>
        </Column>
      </PressableRow>
    </GroupSegment>
  );
}
