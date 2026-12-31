import { List, ListHeader } from '@ponti-studios/ui/data-display';
import { PanelState } from '@ponti-studios/ui/feedback';
import { FormSection } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { LogOut, Mail, Pencil, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useRouteLoaderData } from 'react-router';

import { DeleteButton } from '~/components/design/delete-button';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import {
  isInvitableRole,
  memberDisplayName,
  useCollectionDetail,
  useDeleteCollection,
  useInviteMember,
  useLeaveCollection,
  useRemoveCollectionItem,
  useRemoveMember,
  useUpdateCollection,
} from '~/hooks/use-collections';
import type { User } from '~/lib/auth.server';

import { RoleSelect } from './role-select';
import { VisibilityRow } from './visibility-select';

function EditCollectionDialog({
  collectionId,
  name,
  description,
  visibility,
}: {
  collectionId: string;
  name: string;
  description: string | null;
  visibility: 'private' | 'shared';
}) {
  const [open, setOpen] = useState(false);
  const [nameValue, setNameValue] = useState(name);
  const [descriptionValue, setDescriptionValue] = useState(description ?? '');
  const [visibilityValue, setVisibilityValue] = useState(visibility);
  const updateCollection = useUpdateCollection(collectionId);

  const trimmedName = nameValue.trim();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setNameValue(name);
      setDescriptionValue(description ?? '');
      setVisibilityValue(visibility);
    }
  }

  function handleSubmit() {
    if (!trimmedName) return;
    updateCollection.mutate(
      {
        name: trimmedName,
        description: descriptionValue.trim() || null,
        visibility: visibilityValue,
      },
      { onSuccess: () => setOpen(false) },
    );
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogTrigger asChild>
        <Button aria-label="Edit collection" size="icon-sm" variant="ghost">
          <Pencil className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit collection</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormSection>
            <FormSection.Input
              label="Name"
              name="name"
              value={nameValue}
              onChange={(e) => setNameValue(e.target.value)}
            />
            <FormSection.TextArea
              label="Description"
              name="description"
              placeholder="Optional"
              value={descriptionValue}
              onChange={(e) => setDescriptionValue(e.target.value)}
            />
            <VisibilityRow onChange={setVisibilityValue} value={visibilityValue} />
          </FormSection>
          {updateCollection.isError ? (
            <p className="text-sm text-destructive-text">Could not save changes.</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            disabled={updateCollection.isPending || !trimmedName}
            onClick={handleSubmit}
            type="button"
          >
            {updateCollection.isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function InviteMemberDialog({
  collectionId,
  ownEmail,
}: {
  collectionId: string;
  ownEmail: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('viewer');
  const inviteMember = useInviteMember(collectionId);

  const trimmedEmail = email.trim();
  const isSelfInvite =
    !!ownEmail && !!trimmedEmail && trimmedEmail.toLowerCase() === ownEmail.toLowerCase();

  function handleSubmit() {
    if (!trimmedEmail || isSelfInvite) return;
    inviteMember.mutate(
      { email: trimmedEmail, role },
      {
        onSuccess: () => {
          setEmail('');
          setOpen(false);
        },
      },
    );
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus /> Invite
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite a collaborator</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormSection>
            <FormSection.Input
              label="Email"
              name="email"
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <FormSection.Picker
              label="Role"
              value={role}
              onPick={(v) => {
                if (isInvitableRole(v)) setRole(v);
              }}
              options={[
                { value: 'viewer', label: 'Viewer' },
                { value: 'editor', label: 'Editor' },
              ]}
            />
          </FormSection>
          {isSelfInvite ? (
            <p className="text-sm text-destructive-text">You can't invite yourself.</p>
          ) : null}
          {inviteMember.isError ? (
            <p className="text-sm text-destructive-text">Could not send invite.</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            disabled={inviteMember.isPending || !trimmedEmail || isSelfInvite}
            onClick={handleSubmit}
            type="button"
          >
            {inviteMember.isPending ? 'Inviting…' : 'Send invite'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type CollectionDetailResult = NonNullable<ReturnType<typeof useCollectionDetail>['data']>;
type CollectionRecord = NonNullable<CollectionDetailResult['collection']>;
type CollectionItem = CollectionDetailResult['items'][number];
type CollectionMember = CollectionDetailResult['members'][number];

function collectionTitle(
  collection: CollectionRecord | null | undefined,
  isPending: boolean,
): string {
  return collection?.name ?? (isPending ? 'Loading…' : 'Collection');
}

function isMissingCollection(
  collection: CollectionRecord | null | undefined,
  error: unknown,
  isPending: boolean,
): boolean {
  return !isPending && !error && !collection;
}

function CollectionPageActions({
  canLeave,
  collection,
  collectionId,
  isLeaving,
  isOwner,
  onDelete,
  onLeave,
}: {
  canLeave: boolean;
  collection: CollectionRecord;
  collectionId: string;
  isLeaving: boolean;
  isOwner: boolean;
  onDelete: () => void;
  onLeave: () => void;
}) {
  return (
    <>
      {isOwner ? (
        <>
          <EditCollectionDialog
            collectionId={collectionId}
            description={collection.description}
            name={collection.name}
            visibility={collection.visibility}
          />
          <DeleteButton itemName={collection.name} onConfirm={onDelete} />
        </>
      ) : null}
      {canLeave ? (
        <Button disabled={isLeaving} onClick={onLeave} size="sm" variant="outline">
          <LogOut className="size-4" /> Leave
        </Button>
      ) : null}
    </>
  );
}

function CollectionItemRow({
  canManageItems,
  item,
  onRemove,
}: {
  canManageItems: boolean;
  item: CollectionItem;
  onRemove: (item: CollectionItem) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">
            {item.entityName ?? '(unnamed)'}
          </span>
          <Badge variant="secondary">{item.entityType}</Badge>
        </div>
        {item.note ? (
          <p className="truncate text-[13px] text-muted-foreground">{item.note}</p>
        ) : null}
      </div>
      <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
        {dateFormatter.format(new Date(item.addedAt))}
      </span>
      {canManageItems ? (
        <DeleteButton
          itemName={item.entityName ?? 'this item'}
          label="Remove"
          variant="ghost"
          onConfirm={() => onRemove(item)}
        />
      ) : null}
    </li>
  );
}

function CollectionItemsCard({
  canManageItems,
  items,
  onRemoveItem,
}: {
  canManageItems: boolean;
  items: CollectionItem[];
  onRemoveItem: (item: CollectionItem) => void;
}) {
  return (
    <SectionCard>
      <ListHeader count={items.length} title="Items" />
      {items.length === 0 ? (
        <PanelState title="Nothing in this collection yet" />
      ) : (
        <List.Items ariaLabel="Collection items">
          {items.map((item) => (
            <CollectionItemRow
              canManageItems={canManageItems}
              item={item}
              key={item.id}
              onRemove={onRemoveItem}
            />
          ))}
        </List.Items>
      )}
    </SectionCard>
  );
}

function CollectionMemberRow({
  canManage,
  collectionId,
  currentUserId,
  isOwner,
  isRemoving,
  member,
  onRemove,
}: {
  canManage: boolean;
  collectionId: string;
  currentUserId: string | undefined;
  isOwner: boolean;
  isRemoving: boolean;
  member: CollectionMember;
  onRemove: (memberId: string) => void;
}) {
  const isSelf = member.userId === currentUserId;

  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm text-foreground">{memberDisplayName(member)}</span>
        {isOwner && !isSelf && member.role !== 'owner' ? (
          <RoleSelect collectionId={collectionId} memberId={member.id} role={member.role} />
        ) : (
          <Badge variant={member.role === 'owner' ? 'default' : 'secondary'}>{member.role}</Badge>
        )}
        {!member.acceptedAt ? (
          <Badge className="gap-1" variant="outline">
            <Mail className="size-3" /> Pending
          </Badge>
        ) : null}
      </div>
      {canManage ? (
        <DeleteButton
          itemName={memberDisplayName(member)}
          label="Remove collaborator"
          variant="ghost"
          disabled={isRemoving}
          onConfirm={() => onRemove(member.id)}
        />
      ) : null}
    </li>
  );
}

function CollectionMembersCard({
  collectionId,
  currentUserEmail,
  currentUserId,
  isOwner,
  members,
  onRemoveMember,
  removingMemberId,
}: {
  collectionId: string;
  currentUserEmail: string | undefined;
  currentUserId: string | undefined;
  isOwner: boolean;
  members: CollectionMember[];
  onRemoveMember: (memberId: string) => void;
  removingMemberId: string | undefined;
}) {
  return (
    <SectionCard>
      <ListHeader
        action={
          isOwner ? (
            <InviteMemberDialog collectionId={collectionId} ownEmail={currentUserEmail} />
          ) : undefined
        }
        count={members.length}
        title="Collaborators"
      />
      <List.Items ariaLabel="Collaborators">
        {members.map((member) => {
          const isSelf = member.userId === currentUserId;
          const canManage = isOwner && !isSelf && member.role !== 'owner';
          return (
            <CollectionMemberRow
              canManage={canManage}
              collectionId={collectionId}
              currentUserId={currentUserId}
              isOwner={isOwner}
              isRemoving={removingMemberId === member.id}
              key={member.id}
              member={member}
              onRemove={onRemoveMember}
            />
          );
        })}
      </List.Items>
    </SectionCard>
  );
}

export function CollectionDetailPage({ collectionId }: { collectionId: string }) {
  const navigate = useNavigate();
  const layoutData = useRouteLoaderData<{ user: User | null }>('routes/_authenticated');
  const currentUserId = layoutData?.user?.id;
  const currentUserEmail = layoutData?.user?.email;
  const { data, error, isPending, refetch } = useCollectionDetail(collectionId);
  const removeMember = useRemoveMember(collectionId);
  const removeItem = useRemoveCollectionItem(collectionId);
  const deleteCollection = useDeleteCollection(collectionId);
  const leaveCollection = useLeaveCollection(collectionId);

  const collection = data?.collection;
  const items = data?.items ?? [];
  const members = data?.members ?? [];
  const viewerRole = data?.viewerRole ?? null;
  const isOwner = viewerRole === 'owner';
  const canManageItems = isOwner || viewerRole === 'editor';
  const canLeave = viewerRole === 'editor' || viewerRole === 'viewer';

  function goToCollectionsList() {
    // eslint-disable-next-line no-void -- fire-and-forget navigation, result intentionally unused
    void navigate('/collections', { viewTransition: true });
  }

  function handleLeave() {
    if (!window.confirm(`Leave "${collection?.name}"?`)) return;
    leaveCollection.mutate(undefined, { onSuccess: goToCollectionsList });
  }

  function handleRetry() {
    // eslint-disable-next-line no-void -- fire-and-forget refetch, result intentionally unused
    void refetch();
  }

  function handleDelete() {
    deleteCollection.mutate(undefined, { onSuccess: goToCollectionsList });
  }

  function handleRemoveItem(item: CollectionItem) {
    removeItem.mutate({ entityType: item.entityType, entityId: item.entityId });
  }

  function handleRemoveMember(memberId: string) {
    removeMember.mutate({ memberId });
  }

  const removingMemberId = removeMember.isPending ? removeMember.variables?.memberId : undefined;

  return (
    <div>
      <PageHeader
        title={collectionTitle(collection, isPending)}
        description={collection?.description ?? undefined}
        actions={
          collection ? (
            <CollectionPageActions
              canLeave={canLeave}
              collection={collection}
              collectionId={collectionId}
              isLeaving={leaveCollection.isPending}
              isOwner={isOwner}
              onDelete={handleDelete}
              onLeave={handleLeave}
            />
          ) : null
        }
      />

      {error ? (
        <PanelState
          title="Collection unavailable"
          action={
            <Button onClick={handleRetry} variant="secondary">
              Try again
            </Button>
          }
        />
      ) : null}

      {isMissingCollection(collection, error, isPending) ? (
        <PanelState
          title="Not found"
          description="This collection doesn't exist, or you don't have access to it."
        />
      ) : null}

      {collection ? (
        <div className="flex flex-col gap-4">
          <CollectionItemsCard
            canManageItems={canManageItems}
            items={items}
            onRemoveItem={handleRemoveItem}
          />
          <CollectionMembersCard
            collectionId={collectionId}
            currentUserEmail={currentUserEmail}
            currentUserId={currentUserId}
            isOwner={isOwner}
            members={members}
            onRemoveMember={handleRemoveMember}
            removingMemberId={removingMemberId}
          />
        </div>
      ) : null}
    </div>
  );
}
