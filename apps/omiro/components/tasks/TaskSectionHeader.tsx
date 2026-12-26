import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';

interface TaskSectionHeaderProps {
  title: string;
  detail?: string;
}

export function TaskSectionHeader({ title, detail }: TaskSectionHeaderProps) {
  const styles = useStyles(() => ({
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 4,
      paddingTop: 10,
    },
  }));
  return (
    <View style={styles.row}>
      <AppText variant="overline" tone="mutedForeground">
        {title}
      </AppText>
      {detail ? (
        <AppText variant="footnote" tone="mutedForeground">
          {detail}
        </AppText>
      ) : null}
    </View>
  );
}
