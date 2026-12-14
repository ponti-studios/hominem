import type { PlanMonthlyUsageStatus } from '@hominem/rpc/types';
import { Text, View } from 'react-native';

import { SectionLabel, SettingsGroup } from '~/components/settings/SettingsRow';
import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

function formatTokens(amount: number): string {
  return amount >= 1_000_000
    ? `${(amount / 1_000_000).toFixed(1)}M`
    : amount.toLocaleString('en-GB');
}

// The period starts on the first of the month (UTC); the allowance resets
// when the next period starts.
function formatResetDate(periodStart: string): string {
  const start = new Date(periodStart);
  const reset = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return reset.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function UsageSection({ monthlyUsage }: { monthlyUsage: PlanMonthlyUsageStatus }) {
  const {
    destructive: destructiveColor,
    foreground: textPrimaryColor,
    tertiary: tertiaryColor,
  } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    usageSection: { gap: 8 },
    cardContent: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
    summaryRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    iconSlot: { alignItems: 'center', width: 24 },
    summaryText: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    usageAmount: {
      fontSize: 20,
      fontWeight: '600',
      letterSpacing: -0.3,
      color: theme.colors.foreground,
    },
    usageLimit: { color: theme.colors.mutedForeground },
    meterTrack: {
      backgroundColor: theme.colors.border,
      borderRadius: 3,
      height: 6,
      overflow: 'hidden',
    },
    meterFill: { borderRadius: 3, height: 6 },
    footerRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    footerText: { color: theme.colors.mutedForeground, fontSize: 13 },
    percentText: { fontSize: 13, fontWeight: '600' },
  }));

  const usagePercent = monthlyUsage.percentUsed;
  const clampedPercent = Math.min(100, Math.max(0, usagePercent));
  const resetDate = formatResetDate(monthlyUsage.periodStart);
  const meterColor = monthlyUsage.isOverLimit ? destructiveColor : textPrimaryColor;

  return (
    <View testID="settings-usage-section" style={styles.usageSection}>
      <SectionLabel>{t.settings.usage.section}</SectionLabel>
      <SettingsGroup>
        <View style={styles.cardContent}>
          <View style={styles.summaryRow}>
            <View style={styles.iconSlot}>
              <AppIcon name="chart.bar" size={18} tintColor={tertiaryColor} />
            </View>
            <View style={styles.summaryText}>
              <Text style={[styles.usageAmount, { fontVariant: ['tabular-nums'] }]}>
                {formatTokens(monthlyUsage.totalTokens)}
              </Text>
              <Text style={[styles.usageLimit, { fontVariant: ['tabular-nums'] }]}>
                {monthlyUsage.unlimited
                  ? t.settings.usage.unlimited
                  : t.settings.usage.limitOf(formatTokens(monthlyUsage.limitTokens ?? 0))}
              </Text>
            </View>
          </View>

          {monthlyUsage.unlimited ? null : (
            <View style={styles.meterTrack}>
              <View
                style={[
                  styles.meterFill,
                  { backgroundColor: meterColor, width: `${clampedPercent}%` },
                ]}
              />
            </View>
          )}

          <View style={styles.footerRow}>
            {monthlyUsage.unlimited || monthlyUsage.isOverLimit ? null : (
              <Text style={[styles.percentText, { color: textPrimaryColor }]}>
                {t.settings.usage.percentUsed(usagePercent.toFixed(0))}
              </Text>
            )}
            <Text
              style={[
                styles.footerText,
                monthlyUsage.isOverLimit ? { color: destructiveColor } : null,
              ]}
            >
              {monthlyUsage.isOverLimit
                ? t.settings.usage.overLimit(resetDate)
                : t.settings.usage.resetsOn(resetDate)}
            </Text>
          </View>
        </View>
      </SettingsGroup>
    </View>
  );
}
