import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';

interface ImportPromptProps {
  count: number | null;
  busy: boolean;
  onImport: () => void;
  onStartFresh: () => void;
}

export function ImportPrompt({ count, busy, onImport, onStartFresh }: ImportPromptProps) {
  const styles = useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      gap: 12,
      padding: 20,
    },
    actions: { gap: 8, paddingTop: 4 },
  }));
  return (
    <View style={styles.card} testID="tasks-import-prompt">
      <AppText variant="title2">Import your reminders</AppText>
      <AppText variant="subhead" tone="mutedForeground">
        They move here and leave Reminders.
      </AppText>
      <View style={styles.actions}>
        <Button
          disabled={busy}
          label={count === null ? 'Import' : `Import ${count}`}
          onPress={onImport}
          testID="tasks-import-confirm"
          variant="primary"
        />
        <Button
          disabled={busy}
          label="Start fresh"
          onPress={onStartFresh}
          testID="tasks-import-fresh"
          variant="ghost"
        />
      </View>
    </View>
  );
}
