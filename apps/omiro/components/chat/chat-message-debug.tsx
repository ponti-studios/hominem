import type { ChatMessageItem } from '@hominem/chat';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Surface } from '~/components/ui/surface';

export function MessageDebug({
  message,
  hasReasoning,
}: {
  message: ChatMessageItem;
  hasReasoning: boolean;
}) {
  const styles = useStyles(() => ({
    debugPanel: { gap: 4, paddingHorizontal: 12, paddingVertical: 12, width: '100%' },
    debugText: { opacity: 0.8 },
  }));
  return (
    <Surface radius="sm" tone="background" shadow={false} style={styles.debugPanel}>
      <AppText variant="mono" style={styles.debugText}>
        ID: {message.id}
      </AppText>
      <AppText variant="mono" style={styles.debugText}>
        Role: {message.role}
      </AppText>
      <AppText variant="mono" style={styles.debugText}>
        Created: {message.createdAt || 'unknown'}
      </AppText>
      <AppText variant="mono" style={styles.debugText}>
        Reasoning: {hasReasoning ? 'present' : 'none'}
      </AppText>
      <AppText variant="mono" style={styles.debugText}>
        Tool calls: {message.toolCalls?.length ?? 0}
      </AppText>
    </Surface>
  );
}
