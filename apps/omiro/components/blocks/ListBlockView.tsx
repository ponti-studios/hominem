import type { ListBlock, ListBlockRow } from '@hominem/chat';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import t from '~/translations';

import { formatBlockDay, formatBlockValue } from './format';

const COLLAPSED_ROWS = 5;
// Past this text size an amount beside a name squeezes the name to a few letters a line.
const STACKED_FONT_SCALE = 1.3;

function useListStyles() {
  return useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      borderWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    header: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, paddingVertical: 8 },
    heading: { flex: 1 },
    row: {
      alignItems: 'center',
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 48,
      paddingVertical: 8,
    },
    rowText: { flex: 1 },
    stacked: { alignItems: 'flex-start', flexDirection: 'column', gap: 4 },
    stackedText: { alignSelf: 'stretch' },
    footer: { borderTopColor: theme.colors.border, borderTopWidth: 1, paddingVertical: 12 },
  }));
}

function ListRow({
  row,
  stacked,
  styles,
}: {
  row: ListBlockRow;
  stacked: boolean;
  styles: ReturnType<typeof useListStyles>;
}) {
  const detail = [row.date ? formatBlockDay(row.date) : null, row.subtitle]
    .filter(Boolean)
    .join(' · ');
  const value = row.value ? formatBlockValue(row.value) : null;
  return (
    <View
      accessible
      accessibilityLabel={[row.title, detail, value].filter(Boolean).join(', ')}
      style={[styles.row, stacked && styles.stacked]}
      testID={`block-row-${row.id}`}
    >
      <View style={stacked ? styles.stackedText : styles.rowText}>
        <AppText variant="body">{row.title}</AppText>
        {detail ? (
          <AppText variant="footnote" tone="mutedForeground">
            {detail}
          </AppText>
        ) : null}
      </View>
      {value ? <AppText variant="body">{value}</AppText> : null}
    </View>
  );
}

export function ListBlockView({ block }: { block: ListBlock }) {
  const styles = useListStyles();
  const stacked = useWindowDimensions().fontScale > STACKED_FONT_SCALE;
  const [expanded, setExpanded] = useState(false);
  const { title, subtitle, total, rows, totalRows = rows.length } = block.data;
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const canToggle = rows.length > COLLAPSED_ROWS;
  const notSent = totalRows - rows.length;

  return (
    <View style={styles.card} testID="block-list">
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
        <View style={styles.row}>
          <AppText variant="footnote" tone="mutedForeground">
            {t.blocks.empty}
          </AppText>
        </View>
      ) : (
        shown.map((row) => <ListRow key={row.id} row={row} stacked={stacked} styles={styles} />)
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
    </View>
  );
}
