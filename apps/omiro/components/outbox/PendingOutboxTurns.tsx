import { Pressable, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Row } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';
import type { OutboxRecord } from '~/services/outbox/core/types';
import { useOutboxOperations } from '~/services/outbox/expo/outbox-provider';

function hasTranscript(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }
  const transcript = Reflect.get(payload, 'transcript');
  return typeof transcript === 'string' && transcript.trim().length > 0;
}

function rowMessage(operation: OutboxRecord): string {
  if (operation.state === 'needs_attention') {
    return operation.lastError ?? 'That recording could not be sent.';
  }
  if (operation.state === 'needs_reconcile') {
    return 'Confirming delivery…';
  }
  if (operation.state === 'waiting_retry') {
    return 'Waiting to retry…';
  }
  if (operation.state === 'discarding') {
    return 'Discarding…';
  }
  if (!hasTranscript(operation.payload)) {
    return operation.kind === 'watch-chat-turn'
      ? 'Transcribing Watch recording…'
      : 'Transcribing voice message…';
  }
  return operation.kind === 'watch-chat-turn'
    ? 'Sending Watch recording…'
    : 'Sending voice message…';
}

function canRetry(operation: OutboxRecord): boolean {
  return (
    operation.state === 'needs_attention' ||
    operation.state === 'waiting_retry' ||
    operation.state === 'needs_reconcile'
  );
}

function PendingOutboxRow({
  operation,
  onRetry,
  onDiscard,
}: {
  operation: OutboxRecord;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  const styles = useStyles(() => ({
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    message: { flex: 1 },
    action: { fontWeight: '600' },
    destructive: { fontWeight: '600' },
  }));

  return (
    <Surface radius="xl" shadow={false} style={styles.row} testID={`outbox-row-${operation.id}`}>
      <AppText variant="footnote" style={styles.message}>
        {rowMessage(operation)}
      </AppText>
      <Row gap={10} align="center">
        {canRetry(operation) ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => onRetry(operation.id)}
            testID={`outbox-retry-${operation.id}`}
          >
            <AppText variant="footnote" tone="primaryText" style={styles.action}>
              Retry
            </AppText>
          </Pressable>
        ) : null}
        {operation.state !== 'discarding' ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => onDiscard(operation.id)}
            testID={`outbox-discard-${operation.id}`}
          >
            <AppText variant="footnote" tone="destructive" style={styles.destructive}>
              Discard
            </AppText>
          </Pressable>
        ) : null}
      </Row>
    </Surface>
  );
}

export function PendingOutboxTurns({ orderingKey }: { orderingKey: string }) {
  const { operations, retry, discard } = useOutboxOperations();
  const styles = useStyles(() => ({
    list: { gap: 6, marginBottom: 6 },
  }));
  const pending = operations.filter(
    (operation) => operation.orderingKey === orderingKey && operation.state !== 'delivered',
  );
  if (pending.length === 0) {
    return null;
  }
  const handleRetry = (id: string) => {
    void retry(id);
  };
  const handleDiscard = (id: string) => {
    void discard(id);
  };

  return (
    <View style={styles.list} testID="pending-outbox-turns">
      {pending.map((operation) => (
        <PendingOutboxRow
          key={operation.id}
          operation={operation}
          onRetry={handleRetry}
          onDiscard={handleDiscard}
        />
      ))}
    </View>
  );
}
