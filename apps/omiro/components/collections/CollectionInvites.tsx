import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { GroupRow, RowGroup } from '~/components/ui/screen-kit';
import {
  useAnswerCollectionInvite,
  useReceivedCollectionInvites,
} from '~/services/collections/use-collection-sharing';

import { ROLE_LABELS } from './collection-model';

/** Collections other people want to share. Takes no space when there are none. */
export function CollectionInvites({ onJoined }: { onJoined: (collectionId: string) => void }) {
  const invites = useReceivedCollectionInvites();
  const answer = useAnswerCollectionInvite();
  const styles = useStyles(() => ({
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    text: { flex: 1, minWidth: 0 },
  }));
  if (invites.isError) {
    return (
      <RowGroup>
        <GroupRow
          onPress={() => {
            void invites.refetch();
          }}
          testID="collection-invites-retry"
          title="Invites unavailable. Try again"
        />
      </RowGroup>
    );
  }
  return (
    <RowGroup testID="collection-invites" title="Invites">
      {(invites.data ?? []).map(({ collection, role }) => {
        const reply = (accept: boolean) =>
          answer.mutate(
            { accept, collectionId: collection.id },
            {
              onError: () => Alert.alert('Couldn’t answer this invite'),
              onSuccess: () => {
                if (accept) {
                  onJoined(collection.id);
                }
              },
            },
          );
        const answering = answer.isPending && answer.variables.collectionId === collection.id;
        return (
          <View key={collection.id} style={styles.row}>
            <View style={styles.text}>
              <AppText numberOfLines={1}>{collection.name}</AppText>
              <AppText tone="mutedForeground" variant="footnote">
                {ROLE_LABELS[role]}
              </AppText>
            </View>
            <Button
              disabled={answer.isPending}
              label="Decline"
              onPress={() => reply(false)}
              size="sm"
              testID={`collection-decline-${collection.id}`}
              variant="ghost"
            />
            <Button
              disabled={answer.isPending}
              label="Join"
              loading={answering && answer.variables.accept}
              onPress={() => reply(true)}
              size="sm"
              testID={`collection-join-${collection.id}`}
            />
          </View>
        );
      })}
    </RowGroup>
  );
}
