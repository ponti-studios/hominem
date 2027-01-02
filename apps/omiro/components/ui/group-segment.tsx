import type { ReactNode } from 'react';
import { View } from 'react-native';

import { hairline, useStyles } from '~/components/theme';

/** One row's slice of a grouped container, for long lists that cannot put a `RowGroup` around it. */
export function GroupSegment({
  children,
  first,
  last,
}: {
  children: ReactNode;
  first: boolean;
  last: boolean;
}) {
  const styles = useStyles((theme) => ({
    segment: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderLeftWidth: hairline,
      borderRightWidth: hairline,
      overflow: 'hidden',
    },
    first: {
      borderTopLeftRadius: theme.borderRadii.lg,
      borderTopRightRadius: theme.borderRadii.lg,
      borderTopWidth: hairline,
    },
    last: {
      borderBottomLeftRadius: theme.borderRadii.lg,
      borderBottomRightRadius: theme.borderRadii.lg,
      borderBottomWidth: hairline,
    },
    divider: { backgroundColor: theme.colors.border, height: hairline, marginLeft: 14 },
  }));
  return (
    <View style={[styles.segment, first ? styles.first : null, last ? styles.last : null]}>
      {first ? null : <View style={styles.divider} />}
      {children}
    </View>
  );
}
