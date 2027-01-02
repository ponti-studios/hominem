import type { UpdateCollectionInput } from '@hominem/rpc/types';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Switch } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { ControlRow } from '~/components/ui/control-row';
import { DangerRow } from '~/components/ui/danger-row';
import { EmptyState } from '~/components/ui/EmptyState';
import { InlineText } from '~/components/ui/inline-text';
import { Column } from '~/components/ui/layout';
import { confirmRemoval, promptWithChoices } from '~/components/ui/prompts';
import { AppScreen, GroupRow, Notice, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import { useAuth } from '~/services/auth/auth-provider';
import type { CollectionDetail } from '~/services/collections/collections-schema';
import {
  useInviteMember,
  useRemoveMember,
  useSetMemberRole,
  type InvitableRole,
} from '~/services/collections/use-collection-sharing';
import {
  useCollection,
  useDeleteCollection,
  useLeaveCollection,
  useUpdateCollection,
} from '~/services/collections/use-collections';
import { COLLECTIONS_ROUTE } from '~/services/navigation/routes';

import { memberName, ROLE_LABELS, sortMembers, type CollectionMember } from './collection-model';

const NAME_LIMIT = 200;
const DESCRIPTION_LIMIT = 2000;

function Settings({ collection }: { collection: NonNullable<CollectionDetail['collection']> }) {
  const update = useUpdateCollection(collection.id);
  const [failed, setFailed] = useState(false);
  const styles = useStyles((theme) => ({
    description: { fontSize: 16, lineHeight: 23, minHeight: 46 },
    name: { ...theme.textVariants.title2 },
    // React Native pins a switch to the top of its row by default.
    toggle: { alignSelf: 'center' },
  }));
  const shared =
    (update.isPending ? update.variables.visibility : undefined) ?? collection.visibility;

  async function save(input: UpdateCollectionInput) {
    try {
      await update.mutateAsync(input);
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }

  return (
    <>
      {failed ? <Notice>Couldn’t save. Try again</Notice> : null}
      <RowGroup>
        <Column paddingHorizontal={14} paddingVertical={14}>
          <InlineText
            label="Name"
            maxLength={NAME_LIMIT}
            onSave={(name) => save({ name })}
            required
            style={styles.name}
            testID="collection-name"
            value={collection.name}
          />
        </Column>
        <Column paddingHorizontal={14} paddingVertical={14}>
          <InlineText
            label="Description"
            maxLength={DESCRIPTION_LIMIT}
            multiline
            onSave={(description) => save({ description: description || null })}
            placeholder="Description"
            style={styles.description}
            testID="collection-description-input"
            value={collection.description ?? ''}
          />
        </Column>
        <ControlRow title="Shared">
          <Switch
            accessibilityLabel="Shared"
            disabled={update.isPending}
            onValueChange={(next) => {
              void save({ visibility: next ? 'shared' : 'private' });
            }}
            style={styles.toggle}
            testID="collection-visibility"
            value={shared === 'shared'}
          />
        </ControlRow>
      </RowGroup>
    </>
  );
}

function People({
  collectionId,
  isOwner,
  members,
}: {
  collectionId: string;
  isOwner: boolean;
  members: readonly CollectionMember[];
}) {
  const { currentUser } = useAuth();
  const invite = useInviteMember(collectionId);
  const setRole = useSetMemberRole(collectionId);
  const removeMember = useRemoveMember(collectionId);

  function askWhom(email?: string) {
    const as = (role: InvitableRole) => (next: string) =>
      invite.mutate({ email: next, role }, { onError: () => askWhom(next) });
    promptWithChoices(
      'Invite by email',
      [
        { label: 'As viewer', onValue: as('viewer') },
        { label: 'As editor', onValue: as('editor') },
      ],
      {
        keyboard: 'email-address',
        ...(email ? { message: 'Couldn’t invite them. Check the address', value: email } : {}),
      },
    );
  }

  function manage(member: CollectionMember) {
    const pending = member.acceptedAt === null;
    const role = member.role === 'editor' ? 'viewer' : 'editor';
    const name = memberName(member);
    const remove = () =>
      removeMember.mutate(member.id, {
        onError: () =>
          Alert.alert(pending ? 'Couldn’t take back this invite' : 'Couldn’t remove them'),
      });
    ActionSheetIOS.showActionSheetWithOptions(
      {
        cancelButtonIndex: 2,
        destructiveButtonIndex: 1,
        options: [
          role === 'editor' ? 'Make editor' : 'Make viewer',
          pending ? 'Take back invite' : 'Remove',
          'Cancel',
        ],
        title: name,
      },
      (index) => {
        if (index === 0) {
          setRole.mutate(
            { memberId: member.id, role },
            { onError: () => Alert.alert('Couldn’t change their role') },
          );
        } else if (index === 1 && pending) {
          remove();
        } else if (index === 1) {
          confirmRemoval(`Remove ${name}?`, remove);
        }
      },
    );
  }

  return (
    <RowGroup testID="collection-people" title="People">
      {sortMembers(members).map((member) => {
        const isSelf = member.userId !== null && member.userId === currentUser?.id;
        const name = isSelf ? 'You' : memberName(member);
        const role = ROLE_LABELS[member.role];
        const pending = member.acceptedAt === null ? 'Invited' : undefined;
        const canManage = isOwner && !isSelf && member.role !== 'owner';
        return (
          <GroupRow
            accessibilityLabel={[name, pending, role].filter(Boolean).join(', ')}
            key={member.id}
            onPress={canManage ? () => manage(member) : undefined}
            subtitle={pending}
            testID={`collection-member-${member.id}`}
            title={name}
            trailing={
              <AppText tone="mutedForeground" variant="subhead">
                {role}
              </AppText>
            }
            trailingIcon={canManage ? 'chevron' : undefined}
          />
        );
      })}
      {isOwner ? (
        <GroupRow
          key="invite"
          leading="plus"
          onPress={() => askWhom()}
          testID="collection-invite"
          title="Invite"
        />
      ) : null}
    </RowGroup>
  );
}

/** How a collection is set up, who is in it, and the way out. */
export function CollectionDetailsScreen({ id }: { id: string }) {
  const router = useRouter();
  const { data, isError, isPending, refetch } = useCollection(id);
  const deleteCollection = useDeleteCollection(id);
  const leaveCollection = useLeaveCollection(id);
  const collection = data?.collection;
  const pull = usePullToRefresh(refetch);
  const backToList = () => router.dismissTo(COLLECTIONS_ROUTE);

  if (!collection) {
    return isPending || isError ? (
      <ScreenStatus error={isError} onRetry={refetch} title="Collection unavailable" />
    ) : (
      <EmptyState icon="square.stack" title="Collection not found" />
    );
  }
  const isOwner = data.viewerRole === 'owner';

  return (
    <AppScreen {...pull} testID="collection-details-screen">
      {isOwner ? <Settings collection={collection} /> : null}
      <People collectionId={id} isOwner={isOwner} members={data.members} />
      <RowGroup>
        {isOwner ? (
          <DangerRow
            disabled={deleteCollection.isPending}
            onPress={() =>
              confirmRemoval(
                `Delete ${collection.name}?`,
                () =>
                  deleteCollection.mutate(undefined, {
                    onError: () => Alert.alert('Couldn’t delete this collection'),
                    onSuccess: backToList,
                  }),
                { action: 'Delete', message: 'What’s in it stays where it is.' },
              )
            }
            testID="collection-delete"
            title="Delete collection"
          />
        ) : (
          <DangerRow
            disabled={leaveCollection.isPending}
            onPress={() =>
              confirmRemoval(
                `Leave ${collection.name}?`,
                () =>
                  leaveCollection.mutate(undefined, {
                    onError: () => Alert.alert('Couldn’t leave this collection'),
                    onSuccess: backToList,
                  }),
                { action: 'Leave' },
              )
            }
            testID="collection-leave"
            title="Leave collection"
          />
        )}
      </RowGroup>
    </AppScreen>
  );
}
