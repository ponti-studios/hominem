import { NativeList } from '@ponti-studios/ui/native';
import { useEffect, useMemo, useRef } from 'react';
import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { useAnswerInvite, useReceivedInvites } from '~/services/places/use-place-sharing';

/** Lists other people want to share. Takes no space when there are none. */
export function ReceivedInvites({
  linkedToken,
  onJoined,
}: {
  /** From an opened invite link, which may be spent or meant for another address. */
  linkedToken?: string;
  onJoined: (listId: string) => void;
}) {
  const { data, isFetchedAfterMount } = useReceivedInvites();
  const invites = useMemo(() => data ?? [], [data]);
  // Judged once, on arrival: answering the invite also takes it off this list.
  const judged = useRef(false);
  useEffect(() => {
    if (linkedToken === undefined || !isFetchedAfterMount || judged.current) {
      return;
    }
    judged.current = true;
    if (!invites.some((invite) => invite.token === linkedToken)) {
      Alert.alert('Invite not found', 'It was answered, taken back, or sent to another address.');
    }
  }, [invites, isFetchedAfterMount, linkedToken]);
  const answer = useAnswerInvite();
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    divided: { borderTopColor: theme.colors.border, borderTopWidth: 1 },
    text: { flex: 1, minWidth: 0 },
  }));
  if (invites.length === 0) {
    return null;
  }
  return (
    <NativeList accessibilityLabel="Invites" testID="places-invites">
      {invites.map((invite, index) => {
        const busy = answer.isPending && answer.variables.invite.id === invite.id;
        const from = invite.invitingUser?.name || invite.invitingUser?.email;
        const reply = (accept: boolean) =>
          answer.mutate(
            { accept, invite },
            {
              onSuccess: () => {
                if (accept) {
                  onJoined(invite.listId);
                }
              },
              onError: (error) => Alert.alert('Could not answer this invite', error.message),
            },
          );
        return (
          <View
            key={invite.id}
            style={[styles.row, index > 0 && styles.divided]}
            testID={`places-invite-${invite.id}`}
          >
            <View style={styles.text}>
              <AppText numberOfLines={1}>{invite.list?.name ?? 'Shared list'}</AppText>
              {from ? (
                <AppText numberOfLines={1} tone="mutedForeground" variant="footnote">
                  {`From ${from}`}
                </AppText>
              ) : null}
            </View>
            <Button
              disabled={answer.isPending}
              label="Decline"
              onPress={() => reply(false)}
              size="sm"
              testID={`places-invite-decline-${invite.id}`}
              variant="ghost"
            />
            <Button
              disabled={answer.isPending}
              label="Join"
              loading={busy && answer.variables.accept}
              onPress={() => reply(true)}
              size="sm"
              testID={`places-invite-accept-${invite.id}`}
            />
          </View>
        );
      })}
    </NativeList>
  );
}
