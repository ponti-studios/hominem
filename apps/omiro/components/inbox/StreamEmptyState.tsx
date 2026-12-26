import { View } from 'react-native';

import { EmptyState } from '~/components/ui/EmptyState';
import t from '~/translations';

import type { InboxTabKind } from './InboxTabScreen';

export function StreamEmptyState({ kind }: { kind: InboxTabKind }) {
  return (
    <View style={{ paddingTop: 48 }}>
      {kind === 'note' ? (
        <EmptyState
          description={t.stream.emptyState.notes.description}
          icon="note.text"
          title={t.stream.emptyState.notes.title}
        />
      ) : (
        <EmptyState
          description={t.stream.emptyState.chats.description}
          icon="bubble.left"
          title={t.stream.emptyState.chats.title}
        />
      )}
    </View>
  );
}
