import { pool } from '@hominem/db/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './saved-places';
import {
  placeListAcceptInviteOutputSchema,
  placeListCreateInviteOutputSchema,
  placeListDeclineInviteOutputSchema,
  placeListDeleteInviteOutputSchema,
  invitePreviewOutputSchema,
  invitesListOutputSchema,
  placeListContainingOutputSchema,
  placeListCreateOutputSchema,
  placeListDeleteOutputSchema,
  placeListGetOutputSchema,
  placeListInvitesOutputSchema,
  placeListRemoveCollaboratorOutputSchema,
  placeListsOutputSchema,
  placeListUpdateOutputSchema,
  myVisitsOutputSchema,
  placeAddToListsOutputSchema,
  placeCreateOutputSchema,
  placeDeleteOutputSchema,
  placeGetOutputSchema,
  placeListOutputSchema,
  placeRemoveFromListOutputSchema,
  placeUpdateOutputSchema,
  placeVisitStatsOutputSchema,
  placeVisitsOutputSchema,
  visitDeleteOutputSchema,
  visitLogOutputSchema,
  visitUpdateOutputSchema,
} from '../../schemas/places-mcp.schema';
import { toolOutput } from '../../testkit/tool-result';
import { callTool, getToolDefinition, listToolsForScopes } from '../tool-registry';

const ownerId = 'c9000000-0000-4000-8000-000000000001';
const otherId = 'c9000000-0000-4000-8000-000000000002';
const missingId = 'c9000000-0000-4000-8000-000000000099';

const owner = { id: ownerId, email: 'places-owner@test.hominem.dev', name: 'Places Owner' };
const other = { id: otherId, email: 'places-other@test.hominem.dev', name: 'Places Other' };

let placeId = '';
let listId = '';
let visitId = '';
let inviteToken = '';
let inviteId = '';

beforeAll(async () => {
  await pool.query(`DELETE FROM "user" WHERE id = ANY($1::text[])`, [[ownerId, otherId]]);
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true), ($4, $5, $6, true)`,
    [owner.id, owner.name, owner.email, other.id, other.name, other.email],
  );
});

afterAll(async () => {
  await pool.query(`DELETE FROM "user" WHERE id = ANY($1::text[])`, [[ownerId, otherId]]);
});

function call(userId: string, name: string, input: unknown = {}) {
  return callTool(userId, name, input);
}

describe('places MCP tools', () => {
  it('registers read, write and confirmation-required tools', () => {
    expect(getToolDefinition('places_list')).toMatchObject({
      readOnly: true,
      scopes: ['places:read'],
    });
    expect(getToolDefinition('places_create')).toMatchObject({
      readOnly: false,
      scopes: ['places:write'],
      destructive: false,
    });
    expect(getToolDefinition('places_delete')).toMatchObject({
      destructive: true,
      requiresConfirmation: true,
    });
    expect(getToolDefinition('places_list_delete')).toMatchObject({
      destructive: true,
      requiresConfirmation: true,
    });

    const readOnlyNames = listToolsForScopes(['places:read']).map((tool) => tool.name);
    expect(readOnlyNames).toContain('places_list');
    expect(readOnlyNames).not.toContain('places_create');
    const writeNames = listToolsForScopes(['places:write']).map((tool) => tool.name);
    expect(writeNames).toContain('places_create');
    expect(writeNames).not.toContain('places_list');
  });

  it('creates, lists, gets and updates a place with cross-user isolation', async () => {
    const created = toolOutput(
      await call(ownerId, 'places_create', {
        googleMapsId: 'mcp-place-1',
        name: 'Blue Bottle',
        address: '1 Main St',
        latitude: 37.77,
        longitude: -122.41,
        photos: ['https://example.com/photo.jpg'],
        types: ['cafe'],
        rating: 4.5,
        priceLevel: 2,
      }),
      placeCreateOutputSchema,
    );
    placeId = created.place.id;
    expect(created.place.name).toBe('Blue Bottle');
    expect(created.place.rating).toBe(4.5);

    const manual = toolOutput(
      await call(ownerId, 'places_create', {
        name: 'Manual Bookmark',
        address: '42 Test Street',
      }),
      placeCreateOutputSchema,
    );
    expect(manual.place.googleMapsId).toMatch(/^manual-/);
    expect(manual.place.name).toBe('Manual Bookmark');
    await call(ownerId, 'places_delete', { id: manual.place.id });

    const listed = toolOutput(
      await call(ownerId, 'places_list', { limit: 10 }),
      placeListOutputSchema,
    );
    expect(listed.count).toBe(1);
    expect(listed.places.map((place) => place.id)).toContain(placeId);

    const byId = toolOutput(
      await call(ownerId, 'places_get', { id: placeId }),
      placeGetOutputSchema,
    );
    expect(byId.place?.id).toBe(placeId);
    const byGoogle = toolOutput(
      await call(ownerId, 'places_get', { googleMapsId: 'mcp-place-1' }),
      placeGetOutputSchema,
    );
    expect(byGoogle.place?.id).toBe(placeId);

    const updated = toolOutput(
      await call(ownerId, 'places_update', { id: placeId, name: 'Blue Bottle Coffee' }),
      placeUpdateOutputSchema,
    );
    expect(updated.place?.name).toBe('Blue Bottle Coffee');

    // Validation: an update with no fields is rejected.
    await expect(call(ownerId, 'places_update', { id: placeId })).rejects.toThrow();

    // Another user sees nothing and cannot mutate or delete it.
    expect(
      toolOutput(await call(otherId, 'places_get', { id: placeId }), placeGetOutputSchema).place,
    ).toBeNull();
    expect(
      toolOutput(
        await call(otherId, 'places_update', { id: placeId, name: 'Hacked' }),
        placeUpdateOutputSchema,
      ).place,
    ).toBeNull();
    expect(
      toolOutput(await call(otherId, 'places_delete', { id: placeId }), placeDeleteOutputSchema)
        .removed,
    ).toBe(false);

    const preview = getToolDefinition('places_delete')?.preview;
    expect(await preview?.(ownerId, { id: placeId })).toMatchObject({
      placeId,
      name: 'Blue Bottle Coffee',
    });
    expect(await preview?.(otherId, { id: placeId })).toBeNull();
  });

  it('creates lists, adds/removes places and enforces ownership', async () => {
    const created = toolOutput(
      await call(ownerId, 'places_list_create', {
        name: 'Oakland Coffee',
        description: 'Weekend spots',
      }),
      placeListCreateOutputSchema,
    );
    listId = created.list.id;
    expect(created.list.places).toEqual([]);

    const lists = toolOutput(
      await call(ownerId, 'places_lists', { limit: 10 }),
      placeListsOutputSchema,
    );
    expect(lists.lists.map((list) => list.id)).toContain(listId);
    expect(lists.lists.find((list) => list.id === listId)).toMatchObject({ placeCount: 0 });

    const detail = toolOutput(
      await call(ownerId, 'places_list_get', { id: listId }),
      placeListGetOutputSchema,
    );
    const createdInList = toolOutput(
      await call(ownerId, 'places_create', {
        name: 'Café de Flore',
        address: '172 Boulevard Saint-Germain, Paris',
        listNames: ['Oakland Coffee'],
      }),
      placeCreateOutputSchema,
    );
    expect(createdInList.place.name).toBe('Café de Flore');
    expect(createdInList.lists?.[0]?.name).toBe('Oakland Coffee');
    expect(createdInList.lists?.[0]?.places.map((item) => item.name)).toContain('Café de Flore');
    await call(ownerId, 'places_delete', { id: createdInList.place.id });
    expect(detail.list?.name).toBe('Oakland Coffee');
    const detailByName = toolOutput(
      await call(ownerId, 'places_list_get', { name: 'oakland coffee' }),
      placeListGetOutputSchema,
    );
    expect(detailByName.list?.id).toBe(listId);
    expect(
      toolOutput(
        await call(otherId, 'places_list_get', { name: 'Oakland Coffee' }),
        placeListGetOutputSchema,
      ).list,
    ).toBeNull();

    const added = toolOutput(
      await call(ownerId, 'places_add_to_lists', { placeId, listIds: [listId] }),
      placeAddToListsOutputSchema,
    );
    expect(added).toEqual({ success: true, addedToLists: 1 });
    const addedAgain = toolOutput(
      await call(ownerId, 'places_add_to_lists', { placeId, listIds: [listId] }),
      placeAddToListsOutputSchema,
    );
    expect(addedAgain.addedToLists).toBe(0);

    const containing = toolOutput(
      await call(ownerId, 'places_list_containing_place', { placeId }),
      placeListContainingOutputSchema,
    );
    expect(containing.lists).toEqual([
      expect.objectContaining({ id: listId, isOwner: true, itemCount: 1 }),
    ]);

    const withPlace = toolOutput(
      await call(ownerId, 'places_list_get', { id: listId }),
      placeListGetOutputSchema,
    );
    expect(withPlace.list?.places).toHaveLength(1);
    expect(withPlace.list?.places[0]?.name).toBe('Blue Bottle Coffee');

    const removed = toolOutput(
      await call(ownerId, 'places_remove_from_list', { placeId, listId }),
      placeRemoveFromListOutputSchema,
    );
    expect(removed.removed).toBe(true);
    expect(removed.list?.places).toEqual([]);
    const removedAgain = toolOutput(
      await call(ownerId, 'places_remove_from_list', { placeId, listId }),
      placeRemoveFromListOutputSchema,
    );
    expect(removedAgain.removed).toBe(false);
    expect(removedAgain.list?.places).toEqual([]);
    // Put the place back for later invite/list checks.
    await call(ownerId, 'places_add_to_lists', { placeId, listIds: [listId] });

    // Before it is public, another user cannot see the list.
    expect(
      toolOutput(await call(otherId, 'places_list_get', { id: listId }), placeListGetOutputSchema)
        .list,
    ).toBeNull();

    const updated = toolOutput(
      await call(ownerId, 'places_list_update', {
        listName: 'Oakland Coffee',
        name: 'Oakland Favourites',
        isPublic: true,
      }),
      placeListUpdateOutputSchema,
    );
    expect(updated.list?.name).toBe('Oakland Favourites');
    expect(updated.list?.isPublic).toBe(true);
    expect(updated.list).not.toHaveProperty('places');

    // A public list is visible read-only to another user.
    const publicView = toolOutput(
      await call(otherId, 'places_list_get', { id: listId }),
      placeListGetOutputSchema,
    );
    expect(publicView.list).toMatchObject({ isPublic: true, isOwnList: false });
    expect(
      toolOutput(
        await call(otherId, 'places_list_update', { id: listId, name: 'Hacked' }),
        placeListUpdateOutputSchema,
      ).list,
    ).toBeNull();
    expect(
      toolOutput(
        await call(otherId, 'places_list_containing_place', { placeId }),
        placeListContainingOutputSchema,
      ).lists,
    ).toEqual([]);
    expect(
      toolOutput(
        await call(otherId, 'places_list_delete', { id: listId }),
        placeListDeleteOutputSchema,
      ).removed,
    ).toBe(false);

    const preview = getToolDefinition('places_list_delete')?.preview;
    expect(await preview?.(ownerId, { id: listId })).toMatchObject({
      listId,
      name: 'Oakland Favourites',
    });
    expect(await preview?.(otherId, { id: listId })).toBeNull();

    // Back to private for the invite collaboration flow below.
    const privatised = toolOutput(
      await call(ownerId, 'places_list_update', { id: listId, isPublic: false }),
      placeListUpdateOutputSchema,
    );
    expect(privatised.list?.isPublic).toBe(false);
  });

  it('logs, updates, lists and summarises visits with cross-user isolation', async () => {
    const logged = toolOutput(
      await call(ownerId, 'places_log_visit', {
        placeId,
        title: 'Morning pour over',
        date: '2026-12-20',
        visitNotes: 'Sat by the window',
        visitRating: 5,
        tags: ['coffee', 'quiet'],
        people: ['Sam'],
      }),
      visitLogOutputSchema,
    );
    visitId = logged.visit?.id ?? '';
    expect(logged.visit?.title).toBe('Morning pour over');
    expect(logged.visit?.tags).toEqual(['coffee', 'quiet']);

    const missingVisit = toolOutput(
      await call(ownerId, 'places_log_visit', {
        placeId: missingId,
        title: 'Nowhere',
        date: '2026-12-20',
      }),
      visitLogOutputSchema,
    );
    expect(missingVisit.visit).toBeNull();

    const placeVisits = toolOutput(
      await call(ownerId, 'places_visits', { placeId, limit: 10 }),
      placeVisitsOutputSchema,
    );
    expect(placeVisits.visits.map((visit) => visit.id)).toEqual([visitId]);

    const myVisits = toolOutput(
      await call(ownerId, 'places_my_visits', { limit: 10 }),
      myVisitsOutputSchema,
    );
    expect(myVisits.count).toBe(1);
    expect(myVisits.visits[0]?.place?.name).toBe('Blue Bottle Coffee');

    const filtered = toolOutput(
      await call(ownerId, 'places_my_visits', {
        placeName: 'blue bottle coffee',
        title: 'pour',
        limit: 5,
      }),
      myVisitsOutputSchema,
    );
    expect(filtered.visits.map((visit) => visit.id)).toEqual([visitId]);
    const filteredOut = toolOutput(
      await call(ownerId, 'places_my_visits', { placeName: 'Roscioli', limit: 5 }),
      myVisitsOutputSchema,
    );
    expect(filteredOut.count).toBe(0);

    const stats = toolOutput(
      await call(ownerId, 'places_visit_stats', { placeId }),
      placeVisitStatsOutputSchema,
    );
    expect(stats).toMatchObject({
      totalVisits: 1,
      averageRating: 5,
      tags: [
        { tag: 'coffee', count: 1 },
        { tag: 'quiet', count: 1 },
      ],
      people: [{ person: 'Sam', count: 1 }],
    });

    const updated = toolOutput(
      await call(ownerId, 'places_update_visit', { visitId, visitRating: 4 }),
      visitUpdateOutputSchema,
    );
    expect(updated.visit?.visitRating).toBe(4);

    // Cross-user isolation: no reads or writes leak.
    expect(
      toolOutput(await call(otherId, 'places_my_visits', { limit: 10 }), myVisitsOutputSchema)
        .count,
    ).toBe(0);
    expect(
      toolOutput(
        await call(otherId, 'places_visits', { placeId, limit: 10 }),
        placeVisitsOutputSchema,
      ).count,
    ).toBe(0);
    expect(
      toolOutput(
        await call(otherId, 'places_update_visit', { visitId, visitRating: 1 }),
        visitUpdateOutputSchema,
      ).visit,
    ).toBeNull();
    expect(
      toolOutput(await call(otherId, 'places_delete_visit', { visitId }), visitDeleteOutputSchema)
        .removed,
    ).toBe(false);
    expect(
      toolOutput(
        await call(otherId, 'places_visit_stats', { placeId }),
        placeVisitStatsOutputSchema,
      ).totalVisits,
    ).toBe(0);

    const preview = getToolDefinition('places_delete_visit')?.preview;
    expect(await preview?.(ownerId, { visitId })).toMatchObject({
      title: 'Morning pour over',
      place: 'Blue Bottle Coffee',
    });
    expect(await preview?.(otherId, { visitId })).toBeNull();

    // The reply carries the remaining history, so a delete must allow more than one row back.
    const spares = [];
    for (const title of ['Second', 'Third', 'Fourth']) {
      const logged = toolOutput(
        await call(ownerId, 'places_log_visit', { placeId, title, date: '2026-01-01' }),
        visitLogOutputSchema,
      );
      spares.push(logged.visit?.id ?? '');
    }
    const trimmed = toolOutput(
      await call(ownerId, 'places_delete_visit', { visitId: spares[0] }),
      visitDeleteOutputSchema,
    );
    expect(trimmed.count).toBe(3);
    await call(ownerId, 'places_delete_visit', { visitId: spares[1] });
    await call(ownerId, 'places_delete_visit', { visitId: spares[2] });

    const deleted = toolOutput(
      await call(ownerId, 'places_delete_visit', { visitId }),
      visitDeleteOutputSchema,
    );
    expect(deleted.removed).toBe(true);
    expect(deleted.visits).toEqual([]);
    expect(deleted.count).toBe(0);
    expect(
      toolOutput(
        await call(ownerId, 'places_visits', { placeId, limit: 10 }),
        placeVisitsOutputSchema,
      ).count,
    ).toBe(0);
  });

  it('invites a collaborator through all invite tools and deletes the list', async () => {
    const createdInvite = toolOutput(
      await call(ownerId, 'places_list_create_invite', {
        listName: 'Oakland Favourites',
        invitedUserEmail: other.email,
      }),
      placeListCreateInviteOutputSchema,
    );
    expect(createdInvite.invite?.status).toBe('pending');
    inviteId = createdInvite.invite?.id ?? '';
    inviteToken = createdInvite.invite?.token ?? '';
    expect(inviteToken).not.toBe('');

    const missingListInvite = toolOutput(
      await call(ownerId, 'places_list_create_invite', {
        listId: missingId,
        invitedUserEmail: other.email,
      }),
      placeListCreateInviteOutputSchema,
    );
    expect(missingListInvite.invite).toBeNull();
    await expect(
      call(otherId, 'places_list_create_invite', {
        listId,
        invitedUserEmail: 'third@example.com',
      }),
    ).rejects.toThrow();

    const sent = toolOutput(
      await call(ownerId, 'places_list_sent_invites', { limit: 10 }),
      invitesListOutputSchema,
    );
    expect(sent.invites.map((invite) => invite.token)).toContain(inviteToken);

    const byList = toolOutput(
      await call(ownerId, 'places_list_invites', { listId, limit: 10 }),
      placeListInvitesOutputSchema,
    );
    expect(byList.invites?.map((invite) => invite.id)).toContain(inviteId);
    expect(
      toolOutput(
        await call(otherId, 'places_list_invites', { listId, limit: 10 }),
        placeListInvitesOutputSchema,
      ).invites,
    ).toBeNull();

    const received = toolOutput(
      await call(otherId, 'places_list_received_invites', { limit: 10 }),
      invitesListOutputSchema,
    );
    expect(received.invites.map((invite) => invite.token)).toContain(inviteToken);
    expect(
      toolOutput(
        await call(ownerId, 'places_list_received_invites', { limit: 10 }),
        invitesListOutputSchema,
      ).count,
    ).toBe(0);

    const preview = toolOutput(
      await call(otherId, 'places_invite_preview', { token: inviteToken }),
      invitePreviewOutputSchema,
    );
    expect(preview.preview).toMatchObject({
      listName: 'Oakland Favourites',
      firstItemName: 'Blue Bottle Coffee',
    });

    const accepted = toolOutput(
      await call(otherId, 'places_list_accept_invite', { listId, token: inviteToken }),
      placeListAcceptInviteOutputSchema,
    );
    expect(accepted.invite?.status).toBe('accepted');

    const sharedList = toolOutput(
      await call(otherId, 'places_list_get', { id: listId }),
      placeListGetOutputSchema,
    );
    expect(sharedList.list?.users.map((user) => user?.id)).toEqual([otherId]);

    const removePreview = getToolDefinition('places_list_remove_collaborator')?.preview;
    expect(await removePreview?.(ownerId, { id: listId, userId: otherId })).toMatchObject({
      listId,
      userEmail: other.email,
    });
    expect(await removePreview?.(otherId, { id: listId, userId: otherId })).toBeNull();

    const removedCollaborator = toolOutput(
      await call(ownerId, 'places_list_remove_collaborator', { id: listId, userId: otherId }),
      placeListRemoveCollaboratorOutputSchema,
    );
    expect(removedCollaborator.removed).toBe(true);
    expect(
      toolOutput(await call(otherId, 'places_list_get', { id: listId }), placeListGetOutputSchema)
        .list,
    ).toBeNull();

    // Re-invite resets the invite to pending, then the invitee declines it.
    const reinvited = toolOutput(
      await call(ownerId, 'places_list_create_invite', {
        listId,
        invitedUserEmail: other.email,
      }),
      placeListCreateInviteOutputSchema,
    );
    const declined = toolOutput(
      await call(otherId, 'places_list_decline_invite', {
        listId,
        token: reinvited.invite?.token ?? '',
      }),
      placeListDeclineInviteOutputSchema,
    );
    expect(declined.declined).toBe(true);
    expect(
      toolOutput(
        await call(otherId, 'places_list_received_invites', { limit: 10 }),
        invitesListOutputSchema,
      ).count,
    ).toBe(0);

    // Re-invite again and revoke it as the owner.
    const finalInvite = toolOutput(
      await call(ownerId, 'places_list_create_invite', {
        listId,
        invitedUserEmail: other.email,
      }),
      placeListCreateInviteOutputSchema,
    );
    const inviteIdToDelete = finalInvite.invite?.id ?? '';
    const deletePreview = getToolDefinition('places_list_delete_invite')?.preview;
    expect(await deletePreview?.(ownerId, { listId, inviteId: inviteIdToDelete })).toMatchObject({
      list: 'Oakland Favourites',
      invitedUserEmail: other.email,
    });
    expect(await deletePreview?.(otherId, { listId, inviteId: inviteIdToDelete })).toBeNull();

    const revoked = toolOutput(
      await call(ownerId, 'places_list_delete_invite', { listId, inviteId: inviteIdToDelete }),
      placeListDeleteInviteOutputSchema,
    );
    expect(revoked.removed).toBe(true);

    const deletedList = toolOutput(
      await call(ownerId, 'places_list_delete', { id: listId }),
      placeListDeleteOutputSchema,
    );
    expect(deletedList.removed).toBe(true);
    expect(
      toolOutput(await call(ownerId, 'places_list_get', { id: listId }), placeListGetOutputSchema)
        .list,
    ).toBeNull();
  });

  it('deletes the place and reports false for unknown ids', async () => {
    const deleted = toolOutput(
      await call(ownerId, 'places_delete', { id: placeId }),
      placeDeleteOutputSchema,
    );
    expect(deleted.removed).toBe(true);
    expect(
      toolOutput(await call(ownerId, 'places_delete', { id: placeId }), placeDeleteOutputSchema)
        .removed,
    ).toBe(false);
    expect(
      toolOutput(await call(ownerId, 'places_get', { id: placeId }), placeGetOutputSchema).place,
    ).toBeNull();
  });
});
