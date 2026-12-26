import type { PlanMonthlyUsageStatus } from '@hominem/rpc/types';
import { Text, View } from 'react-native';

import { SectionLabel, SettingsGroup } from '~/components/settings/SettingsRow';
import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { Column, Row } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';
import t from '~/translations';

function formatTokens(amount: number): string {
  return amount >= 1_000_000
    ? `${(amount / 1_000_000).toFixed(1)}M`
    : amount.toLocaleString('en-GB');
}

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
    cardContent: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
    iconSlot: { alignItems: 'center', width: 24 },
    usageLimit: { color: theme.colors.mutedForeground },
    meterTrack: { height: 6, overflow: 'hidden' },
    meterFill: { borderRadius: 3, height: 6 },
  }));

  const usagePercent = monthlyUsage.percentUsed;
  const clampedPercent = Math.min(100, Math.max(0, usagePercent));
  const resetDate = formatResetDate(monthlyUsage.periodStart);
  const meterColor = monthlyUsage.isOverLimit ? destructiveColor : textPrimaryColor;

  return (
    <Column gap={8} testID="settings-usage-section">
      <SectionLabel>{t.settings.usage.section}</SectionLabel>
      <SettingsGroup>
        <View style={styles.cardContent}>
          <Row gap={10} align="center">
            <View style={styles.iconSlot}>
              <AppIcon name="chart.bar" size={18} tintColor={tertiaryColor} />
            </View>
            <Row gap={6} align="baseline" wrap>
              <AppText variant="title2" style={{ fontVariant: ['tabular-nums'] }}>
                {formatTokens(monthlyUsage.totalTokens)}
              </AppText>
              <Text style={[styles.usageLimit, { fontVariant: ['tabular-nums'] }]}>
                {monthlyUsage.unlimited
                  ? t.settings.usage.unlimited
                  : t.settings.usage.limitOf(formatTokens(monthlyUsage.limitTokens ?? 0))}
              </Text>
            </Row>
          </Row>

          {monthlyUsage.unlimited ? null : (
            <Surface radius="sm" tone="border" shadow={false} style={styles.meterTrack}>
              <View
                style={[
                  styles.meterFill,
                  { backgroundColor: meterColor, width: `${clampedPercent}%` },
                ]}
              />
            </Surface>
          )}

          <Row gap={12} align="center" justify="space-between">
            {monthlyUsage.unlimited || monthlyUsage.isOverLimit ? null : (
              <AppText variant="label" style={{ color: textPrimaryColor }}>
                {t.settings.usage.percentUsed(usagePercent.toFixed(0))}
              </AppText>
            )}
            <AppText
              variant="footnote"
              tone="mutedForeground"
              style={monthlyUsage.isOverLimit ? { color: destructiveColor } : null}
            >
              {monthlyUsage.isOverLimit
                ? t.settings.usage.overLimit(resetDate)
                : t.settings.usage.resetsOn(resetDate)}
            </AppText>
          </Row>
        </View>
      </SettingsGroup>
    </Column>
  );
}
