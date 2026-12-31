import type { ListBlock } from '@hominem/chat';
import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { getChatBlockRoute } from '~/services/navigation/routes';
import t from '~/translations';

import { formatBlockDay, formatBlockValue } from './format';

const COLLAPSED_ROWS = 5;
// Past this text size an amount beside a name squeezes the name to a few letters a line.
const STACKED_FONT_SCALE = 1.3;

function useListStyles() {
  return useStyles((theme) => ({
    header: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    heading: { flex: 1 },
    stacked: { alignItems: 'flex-start', flexDirection: 'column', gap: 4 },
    stackedText: { alignSelf: 'stretch' },
    groupHeading: {
      backgroundColor: theme.colors.secondary,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 6,
    },
    empty: {
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    footer: {
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
  }));
}

export function ListBlockView({ block }: { block: ListBlock }) {
  const router = useRouter();
  const styles = useListStyles();
  const stacked = useWindowDimensions().fontScale > STACKED_FONT_SCALE;
  const [expanded, setExpanded] = useState(false);
  const { title, subtitle, total, rows, totalRows = rows.length } = block.data;
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const canToggle = rows.length > COLLAPSED_ROWS;
  const notSent = totalRows - rows.length;

  return (
    <NativeList testID="block-list">
      <View style={[styles.header, stacked && styles.stacked]}>
        <View style={stacked ? styles.stackedText : styles.heading}>
          <AppText variant="headline" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="footnote" tone="mutedForeground">
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {total ? <AppText variant="headline">{formatBlockValue(total)}</AppText> : null}
      </View>
      {rows.length === 0 ? (
        <View style={styles.empty}>
          <AppText variant="footnote" tone="mutedForeground">
            {t.blocks.empty}
          </AppText>
        </View>
      ) : (
        shown.map((row, index) => {
          const detail = [row.date ? formatBlockDay(row.date) : null, row.subtitle]
            .filter(Boolean)
            .join(' · ');
          const value = row.value ? formatBlockValue(row.value) : null;
          const route = row.href ? getChatBlockRoute(row.href) : null;
          const showGroup = row.group && row.group !== shown[index - 1]?.group;
          const accessibilityLabel = [row.title, detail, value].filter(Boolean).join(', ');
          return (
            <Fragment key={row.id}>
              {showGroup ? (
                <View style={styles.groupHeading}>
                  <AppText variant="caption2" tone="mutedForeground">
                    {row.group}
                  </AppText>
                </View>
              ) : null}
              <NativeListRow
                accessibilityLabel={accessibilityLabel}
                accessibilityRole={route ? 'link' : undefined}
                chevron={Boolean(route)}
                onPress={route ? () => router.push(route) : undefined}
                showDivider
                stacked={stacked}
                subtitle={detail || undefined}
                testID={`block-row-${row.id}`}
                title={row.title}
                trailing={
                  value ? (
                    <AppText style={{ fontVariant: ['tabular-nums'] }} variant="body">
                      {value}
                    </AppText>
                  ) : undefined
                }
              />
            </Fragment>
          );
        })
      )}
      {notSent > 0 && (expanded || !canToggle) ? (
        <View style={styles.footer}>
          <AppText variant="footnote" tone="mutedForeground">
            {t.blocks.notShown(notSent)}
          </AppText>
        </View>
      ) : null}
      {canToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((open) => !open)}
          style={styles.footer}
          testID="block-list-toggle"
        >
          <AppText variant="subhead" tone="primary">
            {expanded ? t.blocks.showLess : t.blocks.showAll(rows.length)}
          </AppText>
        </Pressable>
      ) : null}
    </NativeList>
  );
}
