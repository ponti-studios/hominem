import type { ChatsUsageOutput } from '@hominem/rpc/types';
import { ActivityIndicator, Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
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
  return useStyles((theme) => ({
    stack: { gap: 16 },
    description: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    summaryCard: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 6,
      gap: 4,
      padding: 16,
    },
    overline: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
    },
    totalCost: {
      color: theme.colors.foreground,
      fontSize: 32,
      fontWeight: '600',
      letterSpacing: -0.8,
      lineHeight: 36,
      fontVariant: ['tabular-nums'],
    },
    summaryMeta: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
    },
    metricsRow: { flexDirection: 'row', gap: 8 },
    metricCard: {
      backgroundColor: theme.colors.background,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 6,
      flex: 1,
      gap: 2,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    metricValue: {
      color: theme.colors.foreground,
      fontSize: 20,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
      lineHeight: 24,
    },
    metricDetail: {
      color: theme.colors.mutedForeground,
      fontSize: 11,
      lineHeight: 15,
    },
    sectionLabel: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
    },
    modelList: {
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 6,
      overflow: 'hidden',
    },
    modelRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    modelDivider: {
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
    },
    modelText: { flex: 1, gap: 2, minWidth: 0 },
    modelName: {
      color: theme.colors.foreground,
      fontSize: 15,
      fontWeight: '600',
    },
    modelMeta: {
      color: theme.colors.mutedForeground,
      fontSize: 13,
      lineHeight: 18,
    },
    modelCost: {
      color: theme.colors.foreground,
      fontSize: 15,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    emptyCard: {
      borderColor: theme.colors.border,
      borderStyle: 'dashed',
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 6,
      gap: 12,
      padding: 16,
    },
    emptyText: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
    },
    noteText: {
      color: theme.colors.mutedForeground,
      fontSize: 12,
      lineHeight: 16,
    },
    loading: {
      alignItems: 'center',
      gap: 10,
      justifyContent: 'center',
      paddingVertical: 24,
    },
    loadingText: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
    },
  }));
}

function BreakdownBody({ data }: { data: ChatsUsageOutput }) {
  const styles = useChatCostStyles();
  const { foreground } = useAppTheme().colors;
  const missingPricing = Math.max(0, data.requestCount - data.usageAvailableCount);
  const requestsDetail =
    data.requestCount === 0
      ? t.chat.cost.noneYet
      : data.failedCount > 0
        ? t.chat.cost.failed(data.failedCount)
        : t.chat.cost.succeeded(data.succeededCount);

  return (
    <View style={styles.stack} testID="chat-cost-breakdown">
      <View style={styles.summaryCard}>
        <Text style={styles.overline}>{t.chat.cost.totalCost}</Text>
        <Text style={styles.totalCost} testID="chat-cost-total">
          {formatUsdCost(data.totalCostUsd)}
        </Text>
        <Text style={styles.summaryMeta}>
          {t.chat.cost.summaryMeta(
            t.chat.cost.tokensValue(formatTokens(data.totalTokens)),
            t.chat.cost.requestCount(data.requestCount),
          )}
        </Text>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metricCard}>
          <Text style={styles.overline}>{t.chat.cost.tokens}</Text>
          <Text style={styles.metricValue}>{formatTokens(data.totalTokens)}</Text>
          <Text style={styles.metricDetail}>
            {t.chat.cost.inOut(formatTokens(data.promptTokens), formatTokens(data.outputTokens))}
          </Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.overline}>{t.chat.cost.requests}</Text>
          <Text style={styles.metricValue}>{String(data.requestCount)}</Text>
          <Text style={styles.metricDetail}>{requestsDetail}</Text>
        </View>
      </View>

      <View style={styles.stack}>
        <Text style={styles.sectionLabel}>{t.chat.cost.byModel}</Text>
        {data.byModel.length > 0 ? (
          <View style={styles.modelList}>
            {data.byModel.map((row, index) => (
              <View
                key={row.model ?? 'unknown'}
                style={[styles.modelRow, index > 0 && styles.modelDivider]}
                testID={`chat-cost-model-${index}`}
              >
                <View style={styles.modelText}>
                  <Text numberOfLines={1} style={styles.modelName}>
                    {row.model ?? 'Unknown model'}
                  </Text>
                  <Text style={styles.modelMeta}>
                    {t.chat.cost.requestCount(row.requestCount)} ·{' '}
                    {t.chat.cost.tokensValue(formatTokens(row.totalTokens))}
                  </Text>
                </View>
                <Text style={[styles.modelCost, { color: foreground }]}>
                  {formatUsdCost(row.totalCostUsd)}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard} testID="chat-cost-empty">
            <Text style={styles.emptyText}>{t.chat.cost.empty}</Text>
          </View>
        )}
        {missingPricing > 0 ? (
          <Text style={styles.noteText}>{t.chat.cost.missingPricing(missingPricing)}</Text>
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
        <Text style={styles.loadingText}>{t.chat.cost.loading}</Text>
      </View>
    );
  }

  if (query.isError) {
    return (
      <View style={styles.emptyCard} testID="chat-cost-error">
        <Text accessibilityRole="alert" style={styles.emptyText}>
          {t.chat.cost.loadError}
        </Text>
        <Button
          label={t.chat.cost.retry}
          onPress={() => {
            query.refetch().catch(() => undefined);
          }}
          size="sm"
          variant="outline"
        />
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      <Text style={styles.description}>{t.chat.cost.description}</Text>
      <BreakdownBody data={query.data} />
    </View>
  );
}
