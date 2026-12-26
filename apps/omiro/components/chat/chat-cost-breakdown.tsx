import type { ChatsUsageOutput } from '@hominem/rpc/types';
import { ActivityIndicator, View } from 'react-native';

import { hairline, useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Surface } from '~/components/ui/surface';
import { useChatCost } from '~/services/chat/use-chat-cost';
import t from '~/translations';

const usdFormatters = new Map<number, Intl.NumberFormat>();

function usdFormatter(digits: number) {
  let formatter = usdFormatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    usdFormatters.set(digits, formatter);
  }
  return formatter;
}

function formatUsdCost(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '$0.00';
  }
  const digits = amount === 0 ? 2 : amount < 0.001 ? 6 : amount < 0.1 ? 4 : 2;
  return usdFormatter(digits).format(amount);
}

function formatTokens(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`;
  }
  return value.toLocaleString('en-US');
}

function useChatCostStyles() {
  return useStyles(() => ({
    stack: { gap: 16 },
    summaryCard: { gap: 4, padding: 16 },
    metricsRow: { flexDirection: 'row', gap: 8 },
    metricCard: { flex: 1, gap: 2, paddingHorizontal: 12, paddingVertical: 10 },
    modelList: { overflow: 'hidden' },
    modelRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    modelText: { flex: 1, gap: 2, minWidth: 0 },
    tabular: { fontVariant: ['tabular-nums'] },
    emptyCard: { borderStyle: 'dashed', gap: 12, padding: 16 },
    loading: { alignItems: 'center', gap: 10, justifyContent: 'center', paddingVertical: 24 },
  }));
}

function BreakdownBody({ data }: { data: ChatsUsageOutput }) {
  const styles = useChatCostStyles();
  const { border } = useAppTheme().colors;
  const missingPricing = Math.max(0, data.requestCount - data.usageAvailableCount);
  const requestsDetail =
    data.requestCount === 0
      ? t.chat.cost.noneYet
      : data.failedCount > 0
        ? t.chat.cost.failed(data.failedCount)
        : t.chat.cost.succeeded(data.succeededCount);

  return (
    <View style={styles.stack} testID="chat-cost-breakdown">
      <Surface radius="sm" shadow={false} style={styles.summaryCard}>
        <AppText variant="overline" tone="mutedForeground">
          {t.chat.cost.totalCost}
        </AppText>
        <AppText variant="largeTitle" style={styles.tabular} testID="chat-cost-total">
          {formatUsdCost(data.totalCostUsd)}
        </AppText>
        <AppText variant="footnote" tone="mutedForeground">
          {t.chat.cost.summaryMeta(
            t.chat.cost.tokensValue(formatTokens(data.totalTokens)),
            t.chat.cost.requestCount(data.requestCount),
          )}
        </AppText>
      </Surface>

      <View style={styles.metricsRow}>
        <Surface radius="sm" shadow={false} style={styles.metricCard}>
          <AppText variant="overline" tone="mutedForeground">
            {t.chat.cost.tokens}
          </AppText>
          <AppText variant="title2" style={styles.tabular}>
            {formatTokens(data.totalTokens)}
          </AppText>
          <AppText variant="caption2" tone="mutedForeground">
            {t.chat.cost.inOut(formatTokens(data.promptTokens), formatTokens(data.outputTokens))}
          </AppText>
        </Surface>
        <Surface radius="sm" shadow={false} style={styles.metricCard}>
          <AppText variant="overline" tone="mutedForeground">
            {t.chat.cost.requests}
          </AppText>
          <AppText variant="title2" style={styles.tabular}>
            {String(data.requestCount)}
          </AppText>
          <AppText variant="caption2" tone="mutedForeground">
            {requestsDetail}
          </AppText>
        </Surface>
      </View>

      <View style={styles.stack}>
        <AppText variant="overline" tone="mutedForeground">
          {t.chat.cost.byModel}
        </AppText>
        {data.byModel.length > 0 ? (
          <Surface radius="sm" shadow={false} style={styles.modelList}>
            {data.byModel.map((row, index) => (
              <View
                key={row.model ?? 'unknown'}
                style={[
                  styles.modelRow,
                  index > 0 && { borderTopColor: border, borderTopWidth: hairline },
                ]}
                testID={`chat-cost-model-${index}`}
              >
                <View style={styles.modelText}>
                  <AppText variant="headline" numberOfLines={1}>
                    {row.model ?? 'Unknown model'}
                  </AppText>
                  <AppText variant="footnote" tone="mutedForeground">
                    {t.chat.cost.requestCount(row.requestCount)} ·{' '}
                    {t.chat.cost.tokensValue(formatTokens(row.totalTokens))}
                  </AppText>
                </View>
                <AppText variant="headline" style={styles.tabular}>
                  {formatUsdCost(row.totalCostUsd)}
                </AppText>
              </View>
            ))}
          </Surface>
        ) : (
          <Surface radius="sm" shadow={false} style={styles.emptyCard} testID="chat-cost-empty">
            <AppText variant="footnote" tone="mutedForeground">
              {t.chat.cost.empty}
            </AppText>
          </Surface>
        )}
        {missingPricing > 0 ? (
          <AppText variant="caption1" tone="mutedForeground">
            {t.chat.cost.missingPricing(missingPricing)}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

export function ChatCostBreakdown({ chatId }: { chatId: string }) {
  const query = useChatCost(chatId);
  const styles = useChatCostStyles();

  if (query.isPending) {
    return (
      <View style={styles.loading} testID="chat-cost-loading">
        <ActivityIndicator />
        <AppText variant="footnote" tone="mutedForeground">
          {t.chat.cost.loading}
        </AppText>
      </View>
    );
  }

  if (query.isError) {
    return (
      <Surface radius="sm" shadow={false} style={styles.emptyCard} testID="chat-cost-error">
        <AppText variant="footnote" tone="mutedForeground" accessibilityRole="alert">
          {t.chat.cost.loadError}
        </AppText>
        <Button
          label={t.chat.cost.retry}
          onPress={() => {
            query.refetch().catch(() => undefined);
          }}
          size="sm"
          variant="outline"
        />
      </Surface>
    );
  }

  return (
    <View style={styles.stack}>
      <AppText variant="footnote" tone="mutedForeground">
        {t.chat.cost.description}
      </AppText>
      <BreakdownBody data={query.data} />
    </View>
  );
}
