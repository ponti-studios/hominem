import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Column } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';

interface ImportPromptProps {
  count: number | null;
  busy: boolean;
  onImport: () => void;
  onStartFresh: () => void;
}

export function ImportPrompt({ count, busy, onImport, onStartFresh }: ImportPromptProps) {
  return (
    <Surface gap={12} padding={20} radius="xl" shadow={false} testID="tasks-import-prompt">
      <AppText variant="title2">Import your reminders</AppText>
      <AppText variant="subhead" tone="mutedForeground">
        They move here and leave Reminders.
      </AppText>
      <Column gap={8} paddingTop={4}>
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
      </Column>
    </Surface>
  );
}
