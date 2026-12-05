import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';

interface PageHeaderProps {
  // Where you are, the same label web shows above its titles.
  eyebrow: string;
  title: string;
  leading?: ReactNode;
  actions?: ReactNode;
  testID?: string;
}

// The root screens' title, matching web's: a small mono label with a primary
// dot (and any actions) on the first row, the title underneath.
export function PageHeader({ eyebrow, title, leading, actions, testID }: PageHeaderProps) {
  const styles = useStyles((theme) => ({
    header: { gap: 4, marginBottom: 16 },
    row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
    label: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 },
    dot: {
      backgroundColor: theme.colors.primary,
      borderRadius: theme.borderRadii.pill,
      height: 6,
      width: 6,
    },
    eyebrow: { ...theme.textVariants.overline, color: theme.colors.mutedForeground },
    title: { ...theme.textVariants.largeTitle, color: theme.colors.foreground },
  }));
  return (
    <View style={styles.header} testID={testID}>
      <View style={styles.row}>
        {leading}
        <View style={styles.label}>
          <View style={styles.dot} />
          <Text style={styles.eyebrow}>{eyebrow}</Text>
        </View>
        {actions}
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
    </View>
  );
}
