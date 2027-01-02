import { Alert } from 'react-native';

import type { MonthlyCapInput } from '~/services/finance/use-finance-insights';

import { currencySymbol, parseAmount } from './insights-format';

/** Asks for a month's limit. Anything that isn't an amount asks again with what was typed. */
export function promptForCap({
  category,
  currency,
  onAmount,
  value = '',
}: {
  category: string;
  currency: string;
  onAmount: (amount: number) => void;
  value?: string;
}) {
  Alert.prompt(
    category,
    `${currencySymbol(currency)} a month`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Save',
        onPress: (typed = '') => {
          const amount = parseAmount(typed);
          if (amount === null || amount < 0) {
            promptForCap({ category, currency, onAmount, value: typed });
            return;
          }
          onAmount(amount);
        },
      },
    ],
    'plain-text',
    value,
    'decimal-pad',
  );
}

/** A cap that didn't save keeps its amount, one tap from being sent again. */
export function offerRetry(
  error: Error,
  cap: MonthlyCapInput,
  onRetry: (cap: MonthlyCapInput) => void,
) {
  Alert.alert('Could not save this cap', error.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Try again', onPress: () => onRetry(cap) },
  ]);
}
