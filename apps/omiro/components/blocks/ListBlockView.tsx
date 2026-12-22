import type { ListBlock, ListBlockRow } from '@hominem/chat';
import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { useStyles } from '~/components/theme';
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
    title: { ...theme.textVariants.headline, color: theme.colors.foreground },
    secondary: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    total: { ...theme.textVariants.headline, color: theme.colors.foreground },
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
    rowTitle: { ...theme.textVariants.body, color: theme.colors.foreground },
    value: { ...theme.textVariants.body, color: theme.colors.foreground },
    footer: { borderTopColor: theme.colors.border, borderTopWidth: 1, paddingVertical: 12 },
    toggle: { ...theme.textVariants.subhead, color: theme.colors.primary },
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
        <Text style={styles.rowTitle}>{row.title}</Text>
        {detail ? <Text style={styles.secondary}>{detail}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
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
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.secondary}>{subtitle}</Text> : null}
        </View>
        {total ? <Text style={styles.total}>{formatBlockValue(total)}</Text> : null}
      </View>
      {rows.length === 0 ? (
        <View style={styles.row}>
          <Text style={styles.secondary}>{t.blocks.empty}</Text>
        </View>
      ) : (
        shown.map((row) => <ListRow key={row.id} row={row} stacked={stacked} styles={styles} />)
      )}
      {notSent > 0 && (expanded || !canToggle) ? (
        <View style={styles.footer}>
          <Text style={styles.secondary}>{t.blocks.notShown(notSent)}</Text>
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
          <Text style={styles.toggle}>
            {expanded ? t.blocks.showLess : t.blocks.showAll(rows.length)}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
