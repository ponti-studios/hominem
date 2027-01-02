import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { ActivityIndicator, Alert, ScrollView, Share, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { ControlRow } from '~/components/ui/control-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { confirmRemoval } from '~/components/ui/prompts';
import { WEB_BASE_URL } from '~/constants';
import type { PlaceInvite, PlaceLists } from '~/services/places/places-schema';
import {
  useCreateInvite,
  useDeletePlaceList,
  useListInvites,
  useRemoveCollaborator,
  useRevokeInvite,
  useUpdatePlaceList,
} from '~/services/places/use-place-sharing';

import { ActionTile } from './ActionTile';
import { promptForDescription, promptForInvitee, promptForRename } from './prompts';

function share(path: string) {
  void Share.share({ url: `${WEB_BASE_URL}${path}` }).catch(() =>
    Alert.alert('Could not share this link'),
  );
}

// Nobody is emailed, so the inviter passes the link on themselves.
const shareInvite = (invite: PlaceInvite) =>
  share(`/share/invite/${encodeURIComponent(invite.token)}`);

interface ListCardProps {
  list: PlaceLists[number];
  onClose: () => void;
  onDeleted: () => void;
}

/** Who a list is shared with, and everything its owner can change about it. */
export function ListCard({ list, onClose, onDeleted }: ListCardProps) {
  const { colors } = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const invites = useListInvites(list.id, list.isOwnList);
  const createInvite = useCreateInvite(list.id);
  const revokeInvite = useRevokeInvite(list.id);
  const removePerson = useRemoveCollaborator(list.id);
  const updateList = useUpdatePlaceList(list.id);
  const deleteList = useDeletePlaceList();
  const styles = useStyles((theme) => ({
    fill: { flex: 1 },
    header: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      paddingBottom: 12,
      paddingHorizontal: 20,
    },
    heading: { flex: 1, gap: 2, minWidth: 0 },
    close: { backgroundColor: theme.colors.secondary, borderRadius: theme.borderRadii.pill },
    content: { gap: 16, paddingHorizontal: 16 },
    actions: { flexDirection: 'row', gap: 8 },
    // React Native pins a switch to the top of its row by default.
    toggle: { alignSelf: 'center' },
  }));

  // Someone who accepted is already listed as a person.
  const waiting = (invites.data ?? []).filter((invite) => invite.status !== 'accepted');
  const owner = list.createdBy?.name || list.createdBy?.email;
  const isPublic = updateList.isPending
    ? (updateList.variables.isPublic ?? list.isPublic)
    : list.isPublic;
  const onUpdateError = () => Alert.alert('Could not update this list');

  function invite() {
    promptForInvitee((email) =>
      createInvite.mutate(email, {
        onSuccess: shareInvite,
        onError: (error) => Alert.alert('Could not invite them', error.message),
      }),
    );
  }

  const removeButton = (label: string, testID: string, onPress: () => void) => (
    <IconButton accessibilityLabel={label} onPress={onPress} testID={testID} variant="plain">
      <AppIcon name="xmark" size={16} tintColor={colors.mutedForeground} />
    </IconButton>
  );

  return (
    <View style={styles.fill} testID="list-card">
      <View style={styles.header}>
        <View style={styles.heading}>
          <AppText accessibilityRole="header" numberOfLines={2} testID="list-name" variant="title2">
            {list.name}
          </AppText>
          {list.description ? (
            <AppText tone="mutedForeground" testID="list-description" variant="subhead">
              {list.description}
            </AppText>
          ) : null}
          {list.isOwnList || !owner ? null : (
            <AppText tone="mutedForeground" variant="subhead">
              {`Shared by ${owner}`}
            </AppText>
          )}
        </View>
        <IconButton
          accessibilityLabel="Close"
          onPress={onClose}
          style={styles.close}
          testID="list-close"
          variant="plain"
        >
          <AppIcon name="xmark" size={16} tintColor={colors.mutedForeground} />
        </IconButton>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        style={styles.fill}
      >
        {list.isOwnList || list.isPublic ? (
          <View style={styles.actions}>
            {list.isOwnList ? (
              <ActionTile
                disabled={createInvite.isPending}
                icon="person.2"
                label="Invite"
                onPress={invite}
                primary
                testID="list-invite"
              />
            ) : null}
            {list.isPublic ? (
              <ActionTile
                icon="square.and.arrow.up"
                label="Share"
                onPress={() => share(`/share/list/${encodeURIComponent(list.id)}`)}
                testID="list-share"
              />
            ) : null}
            {list.isOwnList ? (
              <ActionTile
                icon="pencil"
                label="Rename"
                onPress={() =>
                  promptForRename(list.name, (name) =>
                    updateList.mutate({ name }, { onError: onUpdateError }),
                  )
                }
                testID="list-rename"
              />
            ) : null}
          </View>
        ) : null}
        {list.users.length + waiting.length > 0 ? (
          <NativeList accessibilityLabel="People" testID="list-people">
            {list.users.map((person, index) => {
              const name = person.name || person.email || 'Someone';
              return (
                <ControlRow
                  divider={index > 0}
                  key={person.id}
                  subtitle={person.name && person.email ? person.email : undefined}
                  testID={`list-person-${person.id}`}
                  title={name}
                >
                  {list.isOwnList
                    ? removeButton(`Remove ${name}`, `list-remove-${person.id}`, () =>
                        confirmRemoval(`Remove ${name}?`, () =>
                          removePerson.mutate(person.id, {
                            onError: () => Alert.alert('Could not remove them'),
                          }),
                        ),
                      )
                    : null}
                </ControlRow>
              );
            })}
            {waiting.map((pending, index) => {
              const email = pending.invitedUserEmail ?? 'Invited';
              const open = pending.status === 'pending';
              return (
                <ControlRow
                  divider={index + list.users.length > 0}
                  hint="Shares the invite link again"
                  key={pending.id}
                  onPress={open ? () => shareInvite(pending) : undefined}
                  subtitle={open ? 'Invited' : 'Declined'}
                  testID={`list-invite-${pending.id}`}
                  title={email}
                >
                  {removeButton(`Take back invite for ${email}`, `list-revoke-${pending.id}`, () =>
                    revokeInvite.mutate(pending.id, {
                      onError: () => Alert.alert('Could not take back this invite'),
                    }),
                  )}
                </ControlRow>
              );
            })}
          </NativeList>
        ) : null}
        {list.isOwnList && invites.isPending ? (
          <ActivityIndicator color={colors.mutedForeground} />
        ) : null}
        {invites.isError ? (
          <NativeList>
            <NativeListRow
              onPress={() => {
                void invites.refetch();
              }}
              testID="list-invites-retry"
              title="Invites unavailable. Try again"
            />
          </NativeList>
        ) : null}
        {list.isOwnList ? (
          <NativeList accessibilityLabel="Settings">
            <NativeListRow
              chevron
              disabled={updateList.isPending}
              onPress={() =>
                promptForDescription(list.description, (description) =>
                  updateList.mutate(
                    { description: description || null },
                    { onError: onUpdateError },
                  ),
                )
              }
              testID="list-edit-description"
              title={list.description ? 'Edit description' : 'Add description'}
            />
            <ControlRow divider title="Anyone with the link">
              <Switch
                accessibilityLabel="Anyone with the link can view"
                disabled={updateList.isPending}
                onValueChange={(next) =>
                  updateList.mutate({ isPublic: next }, { onError: onUpdateError })
                }
                style={styles.toggle}
                testID="list-public"
                value={isPublic}
              />
            </ControlRow>
            <NativeListRow
              disabled={deleteList.isPending}
              leading=<AppIcon name="trash" size={18} tintColor={colors.destructiveText} />
              onPress={() =>
                confirmRemoval(
                  `Delete ${list.name}?`,
                  () =>
                    deleteList.mutate(list.id, {
                      onSuccess: onDeleted,
                      onError: () => Alert.alert('Could not delete this list'),
                    }),
                  { action: 'Delete', message: 'Its places stay saved.' },
                )
              }
              showDivider
              testID="list-delete"
              title="Delete list"
            />
          </NativeList>
        ) : null}
      </ScrollView>
    </View>
  );
}
