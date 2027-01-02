import { type ReactNode, useState } from 'react';
import { ActionSheetIOS, Alert, TextInput, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { numericTextStyle } from '~/components/theme/tokens';
import { AppText } from '~/components/ui/app-text';
import { Chip } from '~/components/ui/chip';
import { Column, Row } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { ChoiceRow, GroupRow } from '~/components/ui/screen-kit';
import { useSaveForecastCurrency } from '~/services/finance/use-finance-insights';

import { formatFinanceMoney } from '../finance-format';
import { currencySymbol } from './insights-format';

export type FigureTone = 'foreground' | 'warningText' | 'destructiveText';

export const TONES = {
  ok: 'foreground',
  warning: 'warningText',
  danger: 'destructiveText',
} as const satisfies Record<string, FigureTone>;

/** The one figure a screen is about. */
export function Figure({
  label,
  spoken,
  sub,
  testID,
  tone = 'foreground',
  value,
}: {
  label: string;
  /** What VoiceOver says for a value that only reads well on screen, such as "∞". */
  spoken?: string;
  sub?: string | undefined;
  testID: string;
  tone?: FigureTone;
  value: string;
}) {
  const styles = useStyles(() => ({ value: { alignSelf: 'stretch' } }));
  return (
    <Column
      accessible
      accessibilityLabel={[label, spoken ?? value, sub].filter(Boolean).join(', ')}
      accessibilityRole="header"
      align="center"
      gap={2}
      paddingHorizontal={6}
      paddingTop={2}
    >
      <AppText tone="mutedForeground" variant="subhead">
        {label}
      </AppText>
      <AppText
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        numberOfLines={1}
        style={styles.value}
        testID={testID}
        tone={tone}
        variant="balance"
      >
        {value}
      </AppText>
      {sub ? (
        <AppText textAlign="center" tone="mutedForeground" variant="subhead">
          {sub}
        </AppText>
      ) : null}
    </Column>
  );
}

/** An amount at the end of a row. Money in is green; money out is plain. */
export function Money({
  amount,
  currency,
  muted = false,
  signed = false,
}: {
  amount: number;
  currency: string;
  muted?: boolean;
  signed?: boolean;
}) {
  return (
    <AppText
      tone={muted ? 'mutedForeground' : signed && amount > 0 ? 'success' : 'foreground'}
      variant="numeric"
    >
      {formatFinanceMoney(amount, currency)}
    </AppText>
  );
}

export function Meter({ fraction, tone = 'ok' }: { fraction: number; tone?: keyof typeof TONES }) {
  const { destructive, primary, warning } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    track: {
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.pill,
      height: 6,
      overflow: 'hidden',
    },
    fill: { borderRadius: theme.borderRadii.pill, height: 6 },
  }));
  return (
    <View style={styles.track}>
      <View
        style={[
          styles.fill,
          {
            backgroundColor: { ok: primary, warning, danger: destructive }[tone],
            width: `${Math.min(1, Math.max(0, fraction)) * 100}%`,
          },
        ]}
      />
    </View>
  );
}

/** A row whose amount is also drawn as a bar, for budgets and rankings. */
export function MeterRow({
  detail,
  fraction,
  onPress,
  over = false,
  testID,
  title,
  value,
}: {
  detail: string;
  fraction: number;
  onPress?: () => void;
  over?: boolean;
  testID: string;
  title: string;
  value: string;
}) {
  const label = `${title}, ${value}, ${detail}`;
  const content = (
    <>
      <Row align="center" gap={12} justify="space-between">
        <AppText fill minWidth={0} numberOfLines={1}>
          {title}
        </AppText>
        <AppText tone={over ? 'destructiveText' : 'foreground'} variant="numeric">
          {value}
        </AppText>
      </Row>
      <Meter fraction={fraction} tone={over ? 'danger' : 'ok'} />
      <AppText tone="mutedForeground" variant="footnote">
        {detail}
      </AppText>
    </>
  );
  return onPress ? (
    <PressableRow
      accessibilityLabel={label}
      gap={6}
      onPress={onPress}
      paddingHorizontal={14}
      paddingVertical={10}
      testID={testID}
    >
      {content}
    </PressableRow>
  ) : (
    <Column
      accessible
      accessibilityLabel={label}
      gap={6}
      paddingHorizontal={14}
      paddingVertical={10}
      testID={testID}
    >
      {content}
    </Column>
  );
}

/** One part of a screen that failed while the rest did not. */
export function RetryRow({
  onRetry,
  testID,
  title,
}: {
  onRetry: () => unknown;
  testID: string;
  title: string;
}) {
  return (
    <GroupRow
      accessibilityLabel={`${title}. Try again`}
      muted
      onPress={() => {
        onRetry();
      }}
      testID={testID}
      title={title}
      trailing={
        <AppText tone="primaryText" variant="subhead">
          Try again
        </AppText>
      }
    />
  );
}

/** Which currency a screen is showing. Nothing to choose, nothing shown. */
export function CurrencyChip({
  currencies,
  onChange,
  value,
}: {
  currencies: readonly string[];
  onChange: (currency: string) => void;
  value: string | undefined;
}) {
  if (currencies.length < 2 || !value) {
    return null;
  }
  return (
    <Row justify="center">
      <Chip
        icon="chevron.down"
        label={value}
        onPress={() =>
          ActionSheetIOS.showActionSheetWithOptions(
            {
              cancelButtonIndex: currencies.length,
              options: [...currencies, 'Cancel'],
              title: 'Currency',
            },
            (index) => {
              const chosen = currencies[index];
              if (chosen) {
                onChange(chosen);
              }
            },
          )
        }
        testID="finance-currency"
        tone="card"
      />
    </Row>
  );
}

/** The currency the runway, caps and planner are worked out in. */
export function ForecastCurrencyRow({
  currencies,
  value,
}: {
  currencies: readonly string[];
  value: string | null;
}) {
  const saveCurrency = useSaveForecastCurrency();
  return (
    <ChoiceRow
      label="Currency"
      onChange={(currency) =>
        saveCurrency.mutate(currency, {
          onError: (error) => Alert.alert('Could not change the currency', error.message),
        })
      }
      options={currencies.map((code) => ({ label: code, value: code }))}
      testID="finance-forecast-currency"
      value={saveCurrency.isPending ? saveCurrency.variables : value}
    />
  );
}

/** A large amount to type into. */
export function AmountInput({
  autoFocus = false,
  currency,
  label,
  onChangeText,
  testID,
  value,
}: {
  autoFocus?: boolean;
  currency: string;
  label: string;
  onChangeText: (text: string) => void;
  testID: string;
  value: string;
}) {
  const { foreground, tertiary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    input: {
      ...theme.textVariants.balance,
      color: foreground,
      lineHeight: undefined,
      minWidth: 48,
      paddingVertical: 4,
      textAlign: 'left',
    },
    symbol: { ...numericTextStyle },
  }));
  return (
    <Row align="center" gap={4} justify="center">
      <AppText accessibilityElementsHidden style={styles.symbol} tone="tertiary" variant="title1">
        {currencySymbol(currency)}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        autoFocus={autoFocus}
        keyboardType="decimal-pad"
        maxLength={14}
        onChangeText={onChangeText}
        placeholder="0"
        placeholderTextColor={tertiary}
        selectTextOnFocus
        style={styles.input}
        testID={testID}
        value={value}
      />
    </Row>
  );
}

export function SheetHeader({ children, title }: { children?: ReactNode; title: string }) {
  return (
    <Row align="center" gap={12} justify="space-between" minHeight={36}>
      <AppText accessibilityRole="header" variant="title2">
        {title}
      </AppText>
      {children}
    </Row>
  );
}

/** Text being typed for an amount that lives elsewhere, so "12." survives while it means 12. */
export function useAmountText(initial: number | null) {
  return useState(initial === null ? '' : String(initial));
}
