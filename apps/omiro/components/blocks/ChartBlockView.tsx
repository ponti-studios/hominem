import type { ChartBlock } from '@hominem/chat';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Row, Column } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';

import { formatBlockValue, formatPoint, isFigure } from './format';

/** Horizontal bars: a long label gets its own line, at any text size. */
export function ChartBlockView({ block }: { block: ChartBlock }) {
  const styles = useStyles(() => ({
    track: { height: 8, overflow: 'hidden' },
    fill: { height: 8 },
  }));
  const { title, subtitle, total, unit, series } = block.data;
  const [{ points }] = series;
  const largest = Math.max(...points.map((point) => point.y));

  return (
    <Surface
      paddingHorizontal={16}
      paddingVertical={16}
      gap={16}
      shadow={false}
      testID="block-chart"
    >
      <Row gap={12} wrap>
        <Column flexGrow={1} flexShrink={1}>
          <AppText variant="headline" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="footnote" tone="mutedForeground">
              {subtitle}
            </AppText>
          ) : null}
        </Column>
        {total ? (
          <AppText numeric={isFigure(total)} variant="headline">
            {formatBlockValue(total)}
          </AppText>
        ) : null}
      </Row>
      {points.map((point, index) => {
        const value = formatPoint(point.y, unit);
        return (
          <Column
            gap={4}
            accessible
            accessibilityLabel={`${point.x}, ${value}`}
            key={index}
            testID={`block-bar-${index}`}
          >
            <Row gap={8} justify="space-between" wrap>
              <AppText flexShrink={1} variant="body">
                {point.x}
              </AppText>
              <AppText numeric variant="body">
                {value}
              </AppText>
            </Row>
            <Surface radius="sm" shadow={false} style={styles.track} tone="muted">
              {point.y > 0 ? (
                <Surface
                  radius="sm"
                  tone="primary"
                  shadow={false}
                  style={[styles.fill, { width: `${Math.max(2, (point.y / largest) * 100)}%` }]}
                />
              ) : null}
            </Surface>
          </Column>
        );
      })}
    </Surface>
  );
}
