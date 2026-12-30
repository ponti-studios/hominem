import { randomUUID } from 'node:crypto';

import { NotFoundError } from '@hominem/db/errors';

import {
  acceptInviteForOwner,
  createInvite,
  createList,
  declineInviteForOwner,
  deleteInvite,
  deleteList,
  getInvitesByList,
  getListById,
  getListByName,
  getReceivedInvitesForOwner,
  getSentInvites,
  listLists,
  listsContainingPlace,
  previewInvite,
  removeCollaborator,
  updateListSummary,
} from '../../application/place-lists.service';
import {
  addPlaceToLists,
  createPlace,
  deletePlace,
  deleteVisit,
  getMyVisits,
  getPlaceByGoogleMapsId,
  getPlaceById,
  getPlaceVisits,
  getVisitById,
  getVisitStats,
  listPlaces,
  logVisit,
  removePlaceFromList,
  updatePlace,
  updateVisit,
} from '../../application/saved-places.service';
import {
  placeListAcceptInviteInputSchema,
  placeListAcceptInviteOutputSchema,
  placeListCreateInviteInputSchema,
  placeListCreateInviteOutputSchema,
  placeListDeclineInviteInputSchema,
  placeListDeclineInviteOutputSchema,
  placeListDeleteInviteInputSchema,
  placeListDeleteInviteOutputSchema,
  invitePreviewInputSchema,
  invitePreviewOutputSchema,
  invitesListInputSchema,
  invitesListOutputSchema,
  placeListContainingInputSchema,
  placeListContainingOutputSchema,
  placeListCreateInputSchema,
  placeListCreateOutputSchema,
  placeListDeleteInputSchema,
  placeListDeleteOutputSchema,
  placeListGetInputSchema,
  placeListGetOutputSchema,
  placeListInvitesInputSchema,
  placeListInvitesOutputSchema,
  placeListsInputSchema,
  placeListsOutputSchema,
  placeListRemoveCollaboratorInputSchema,
  placeListRemoveCollaboratorOutputSchema,
  placeListUpdateInputSchema,
  placeListUpdateOutputSchema,
  myVisitsInputSchema,
  myVisitsOutputSchema,
  placeAddToListsInputSchema,
  placeAddToListsOutputSchema,
  placeCreateInputSchema,
  placeCreateOutputSchema,
  placeDeleteInputSchema,
  placeDeleteOutputSchema,
  placeGetInputSchema,
  placeGetOutputSchema,
  placeListInputSchema,
  placeListOutputSchema,
  placeRemoveFromListInputSchema,
  placeRemoveFromListOutputSchema,
  placeUpdateInputSchema,
  placeUpdateOutputSchema,
  placeVisitStatsInputSchema,
  placeVisitStatsOutputSchema,
  placeVisitsInputSchema,
  placeVisitsOutputSchema,
  receivedInvitesInputSchema,
  visitDeleteInputSchema,
  visitDeleteOutputSchema,
  visitLogInputSchema,
  visitLogOutputSchema,
  visitUpdateInputSchema,
  visitUpdateOutputSchema,
} from '../../schemas/places-mcp.schema';
import { registerTool } from '../tool-registry';
import {
  placeCreateBlock,
  placeDeleteVisitBlock,
  placeRemoveFromListBlock,
  placeVisitBlock,
  placesListGetBlock,
  placesMyVisitsBlock,
  savedPlacesBlock,
} from './places-blocks';

async function visitWithPlace(ownerUserId: string, visit: Awaited<ReturnType<typeof logVisit>>) {
  if (!visit) return null;
  const place = await getPlaceById(ownerUserId, visit.placeId);
  if (!place) return visit;
  return {
    ...visit,
    place: {
      id: place.id,
      name: place.name,
      address: place.address,
      latitude: place.latitude,
      longitude: place.longitude,
      imageUrl: place.imageUrl,
    },
  };
}

// ── Places ──────────────────────────────────────────────────────────

registerTool(
  {
    name: 'places_list',
    title: 'List saved Places places',
    description:
      "Lists the user's saved Places places, newest first. Optionally filters to places on one list.",
    inputSchema: placeListInputSchema,
    outputSchema: placeListOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    block: savedPlacesBlock,
    guidance: {
      whenToUse:
        'The user asks what places they have saved, or needs a place id before changing one.',
      whenNotToUse: 'Do not use for travel residence history or place visit history tools.',
      produces: ['place ids', 'place names', 'addresses'],
    },
  },
  async (ownerUserId, input) => {
    const places = await listPlaces(ownerUserId, input);
    return { places, count: places.length };
  },
);

registerTool(
  {
    name: 'places_get',
    title: 'Get a saved place',
    description:
      'Gets a saved Places place by its UUID or by its Google Maps place id. Returns null when not found.',
    inputSchema: placeGetInputSchema,
    outputSchema: placeGetOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 1,
    guidance: {
      whenToUse: 'A place id or Google Maps id is known and the user asks for its details.',
      whenNotToUse: 'Do not invent a place id; resolve one with places_list first.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve a stable place id', provides: ['placeId'] },
      ],
      produces: ['place details'],
    },
  },
  async (ownerUserId, input) => {
    const place = input.id
      ? await getPlaceById(ownerUserId, input.id)
      : await getPlaceByGoogleMapsId(ownerUserId, input.googleMapsId!);
    return { place };
  },
);

registerTool(
  {
    name: 'places_create',
    title: 'Save a Places place',
    description:
      "Saves a place by name and optional address (or updates the existing one when a known Google Maps id matches) in the user's Places places, optionally adding it to lists by id or exact name.",
    inputSchema: placeCreateInputSchema,
    outputSchema: placeCreateOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 200,
    destructive: false,
    idempotent: true,
    standaloneWrite: true,
    block: placeCreateBlock,
    guidance: {
      whenToUse:
        'The user asks to save, bookmark or add a place by name and address, or to update a known place. Pass the list name directly in listNames when adding it to a named list.',
      whenNotToUse:
        'Do not create or update a place when the user only asked to view it, or without a name.',
      produces: ['place id', 'saved place', 'updated lists'],
    },
  },
  async (ownerUserId, input) => {
    const { listNames, ...placeInput } = input;
    const resolved = await Promise.all(
      (listNames ?? []).map(async (name) => {
        const list = await getListByName(ownerUserId, name);
        if (!list) throw new NotFoundError(`List "${name}"`);
        return list.id;
      }),
    );
    const listIds = [...new Set([...(placeInput.listIds ?? []), ...resolved])];
    const place = await createPlace(ownerUserId, {
      ...placeInput,
      googleMapsId: placeInput.googleMapsId ?? `manual-${randomUUID()}`,
      ...(listIds.length > 0 ? { listIds } : {}),
    });
    const lists = (await Promise.all(listIds.map((id) => getListById(ownerUserId, id)))).filter(
      (list): list is NonNullable<typeof list> => list !== null,
    );
    return { place, ...(lists.length > 0 ? { lists } : {}) };
  },
);

registerTool(
  {
    name: 'places_update',
    title: 'Update a Places place',
    description:
      'Updates fields on a saved Places place. Returns null when the place does not exist.',
    inputSchema: placeUpdateInputSchema,
    outputSchema: placeUpdateOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: true,
    guidance: {
      whenToUse:
        'A place id is known and the user asks to change its name, address, notes or metadata.',
      whenNotToUse: 'Do not invent a place id.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve a stable place id', provides: ['placeId'] },
      ],
      produces: ['updated place'],
    },
  },
  async (ownerUserId, input) => {
    const { id, ...patch } = input;
    return { place: await updatePlace(ownerUserId, id, patch) };
  },
);

registerTool(
  {
    name: 'places_delete',
    title: 'Delete a Places place',
    description:
      'Deletes a saved Places place and its list memberships and visits. Returns false when not found.',
    inputSchema: placeDeleteInputSchema,
    outputSchema: placeDeleteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    guidance: {
      whenToUse:
        'The user explicitly asks to delete a saved place and the place id has been resolved.',
      whenNotToUse: 'Do not delete without confirmation or with an invented id.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve the place id', provides: ['placeId'] },
      ],
      produces: ['removed state'],
    },
    preview: async (ownerUserId, input) => {
      const parsed = placeDeleteInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const place = await getPlaceById(ownerUserId, parsed.data.id);
      return place ? { placeId: place.id, name: place.name, address: place.address } : null;
    },
  },
  async (ownerUserId, input) => ({ removed: await deletePlace(ownerUserId, input.id) }),
);

registerTool(
  {
    name: 'places_add_to_lists',
    title: 'Add place to Places lists',
    description: 'Adds a saved place to one or more lists the user owns or can edit.',
    inputSchema: placeAddToListsInputSchema,
    outputSchema: placeAddToListsOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: true,
    guidance: {
      whenToUse: 'Place and list ids are known and the user asks to add the place to lists.',
      whenNotToUse: 'Do not invent place or list ids.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve the place id', provides: ['placeId'] },
        { tool: 'places_lists', reason: 'resolve the list ids', provides: ['listId'] },
      ],
      produces: ['added count'],
    },
  },
  async (ownerUserId, input) =>
    (await addPlaceToLists(ownerUserId, input.placeId, input.listIds)) ?? {
      success: false,
      addedToLists: 0,
    },
);

registerTool(
  {
    name: 'places_remove_from_list',
    title: 'Remove place from a Places list',
    description:
      'Removes a saved place from one Places list. Does not delete logged visits. Returns false when the place is not on the list.',
    inputSchema: placeRemoveFromListInputSchema,
    outputSchema: placeRemoveFromListOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    block: placeRemoveFromListBlock,
    guidance: {
      whenToUse:
        'Place and list ids are known and the user asks to remove the saved place from that list; resolve ids with places_list_get first.',
      whenNotToUse:
        'Do not remove a place without confirming the list and place, and do not use to delete a logged visit (use places_delete_visit).',
      produces: ['removed state', 'updated list'],
    },
    preview: async (ownerUserId, input) => {
      const parsed = placeRemoveFromListInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const [place, list] = await Promise.all([
        getPlaceById(ownerUserId, parsed.data.placeId),
        getListById(ownerUserId, parsed.data.listId),
      ]);
      return place && list ? { place: place.name, list: list.name } : null;
    },
  },
  async (ownerUserId, input) => {
    const removed = await removePlaceFromList(ownerUserId, input.placeId, input.listId);
    const list = await getListById(ownerUserId, input.listId);
    return { removed, ...(list ? { list } : {}) };
  },
);

// ── Visits ──────────────────────────────────────────────────────────

registerTool(
  {
    name: 'places_visits',
    title: 'List visits for a Places place',
    description: "Lists the user's visits to one saved place, newest first.",
    inputSchema: placeVisitsInputSchema,
    outputSchema: placeVisitsOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse: 'A place id is known and the user asks about visits to that place.',
      whenNotToUse: 'Do not use for trip travel history; use place_visit_history for that.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve the place id', provides: ['placeId'] },
      ],
      produces: ['visits'],
    },
  },
  async (ownerUserId, input) => {
    const visits = await getPlaceVisits(ownerUserId, input.placeId, { limit: input.limit });
    return { visits, count: visits.length };
  },
);

registerTool(
  {
    name: 'places_log_visit',
    title: 'Log a visit to a Places place',
    description:
      'Records a visit to a saved place with a date, optional notes, rating, review, tags and people.',
    inputSchema: visitLogInputSchema,
    outputSchema: visitLogOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: false,
    block: placeVisitBlock,
    guidance: {
      whenToUse: 'The user asks to log or record a visit to a known saved place.',
      whenNotToUse: 'Do not invent a place id or log a visit without a date and title.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve the place id', provides: ['placeId'] },
      ],
      produces: ['visit id', 'logged visit'],
    },
  },
  async (ownerUserId, input) => {
    const { placeId, ...visitInput } = input;
    return {
      visit: await visitWithPlace(ownerUserId, await logVisit(ownerUserId, placeId, visitInput)),
    };
  },
);

registerTool(
  {
    name: 'places_update_visit',
    title: 'Update a Places visit',
    description:
      "Updates a logged visit's title, date, notes, rating, review, tags or people. Returns null when not found.",
    inputSchema: visitUpdateInputSchema,
    outputSchema: visitUpdateOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: true,
    block: placeVisitBlock,
    guidance: {
      whenToUse:
        'A visit id is known and the user asks to edit the visit; resolve it with places_my_visits using placeName/title filters and a small limit.',
      whenNotToUse: 'Do not invent a visit id.',
      dependencies: [
        { tool: 'places_my_visits', reason: 'resolve a visit id', provides: ['visitId'] },
      ],
      produces: ['updated visit'],
    },
  },
  async (ownerUserId, input) => {
    const { visitId, ...patch } = input;
    return {
      visit: await visitWithPlace(ownerUserId, await updateVisit(ownerUserId, visitId, patch)),
    };
  },
);

registerTool(
  {
    name: 'places_delete_visit',
    title: 'Delete a Places visit',
    description:
      'Deletes a logged visit entry. Does not delete the saved place or remove it from lists. Returns false when not found.',
    inputSchema: visitDeleteInputSchema,
    outputSchema: visitDeleteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 20,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    block: placeDeleteVisitBlock,
    guidance: {
      whenToUse:
        'The user explicitly asks to delete a logged visit and its id is known; resolve it with places_my_visits using placeName/title filters and a small limit.',
      whenNotToUse:
        'Do not delete without confirmation or an invented visit id, and do not use to remove a place from a list (use places_remove_from_list).',
      dependencies: [
        { tool: 'places_my_visits', reason: 'resolve the visit id', provides: ['visitId'] },
      ],
      produces: ['removed state', 'updated visits'],
    },
    preview: async (ownerUserId, input) => {
      const parsed = visitDeleteInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const visit = await getVisitById(ownerUserId, parsed.data.visitId);
      if (!visit) return null;
      const place = await getPlaceById(ownerUserId, visit.placeId);
      return {
        title: visit.title ?? 'Visit',
        date: visit.date.slice(0, 10),
        ...(place ? { place: place.name } : {}),
      };
    },
  },
  async (ownerUserId, input) => {
    const removed = await deleteVisit(ownerUserId, input.visitId);
    // Match the MCP list default so a delete never pulls the whole visit history into the reply.
    const visits = await getMyVisits(ownerUserId, { limit: 20 });
    return { removed, visits, count: visits.length };
  },
);

registerTool(
  {
    name: 'places_my_visits',
    title: 'List my Places visits',
    description:
      "Lists the user's logged place visits, newest first, with place names. Filter by exact placeName and/or title text when locating a specific visit; do not fetch all visits to find one.",
    inputSchema: myVisitsInputSchema,
    outputSchema: myVisitsOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    block: placesMyVisitsBlock,
    guidance: {
      whenToUse:
        'The user asks where they have been or wants to review their logged visits. To resolve one visit to update or delete, pass its placeName and/or title with a small limit.',
      whenNotToUse:
        'Do not use for travel trip history or residence history, and do not fetch a large unfiltered list just to find one specific visit.',
      produces: ['visit ids', 'visited places', 'visit dates'],
    },
  },
  async (ownerUserId, input) => {
    const visits = await getMyVisits(ownerUserId, input);
    return { visits, count: visits.length };
  },
);

registerTool(
  {
    name: 'places_visit_stats',
    title: 'Places place visit stats',
    description:
      "Summarises a place's visits: count, average rating, first/last visit, top tags and people.",
    inputSchema: placeVisitStatsInputSchema,
    outputSchema: placeVisitStatsOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse:
        'A place id is known and the user asks how often or how highly they rated visits there.',
      whenNotToUse: 'Do not invent a place id.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve the place id', provides: ['placeId'] },
      ],
      produces: ['visit statistics'],
    },
  },
  async (ownerUserId, input) => getVisitStats(ownerUserId, input.placeId),
);

// ── Lists ───────────────────────────────────────────────────────────

registerTool(
  {
    name: 'places_lists',
    title: 'List Places lists',
    description:
      'Lists Places lists the user owns or collaborates on, with place counts and collaborators.',
    inputSchema: placeListsInputSchema,
    outputSchema: placeListsOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse: 'The user asks what lists they have or needs a list id before changing one.',
      whenNotToUse:
        'Do not use to answer what is on one named list; resolve its id with places_lists, then call places_list_get, and do not use for generic Hominem collections.',
      produces: ['list ids', 'list names', 'place counts'],
    },
  },
  async (ownerUserId, input) => {
    const lists = await listLists(ownerUserId, { limit: input.limit });
    return {
      lists: lists.map(({ places, ...list }) => ({ ...list, placeCount: places.length })),
      count: lists.length,
    };
  },
);

registerTool(
  {
    name: 'places_list_create',
    title: 'Create a Places list',
    description: 'Creates a named Places list for places, optionally public or described.',
    inputSchema: placeListCreateInputSchema,
    outputSchema: placeListCreateOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 200,
    destructive: false,
    idempotent: false,
    standaloneWrite: true,
    guidance: {
      whenToUse: 'The user explicitly asks to create a new place list.',
      whenNotToUse: 'Do not create a duplicate list without checking places_lists first.',
      produces: ['list id', 'list name'],
    },
  },
  async (ownerUserId, input) => ({ list: await createList(ownerUserId, input) }),
);

registerTool(
  {
    name: 'places_list_get',
    title: 'Get a Places list',
    description:
      'Gets a Places list with its places, collaborators and metadata by UUID or exact name. Returns null when not found or not visible.',
    inputSchema: placeListGetInputSchema,
    outputSchema: placeListGetOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 200,
    block: placesListGetBlock,
    guidance: {
      whenToUse:
        'The user asks what is on a named list or for its contents; pass its exact name when the id is not already known.',
      whenNotToUse: 'Do not invent a list id or name.',
      produces: ['list details', 'list places'],
    },
  },
  async (ownerUserId, input) => ({
    list: input.id
      ? await getListById(ownerUserId, input.id)
      : await getListByName(ownerUserId, input.name!),
  }),
);

registerTool(
  {
    name: 'places_list_update',
    title: 'Update a Places list',
    description:
      "Updates a list's name, description or public visibility by id or exact list name. Only the owner can update it.",
    inputSchema: placeListUpdateInputSchema,
    outputSchema: placeListUpdateOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: true,
    standaloneWrite: true,
    guidance: {
      whenToUse:
        'The user owns a list and asks to rename it, change its description or make it public/private. Pass the list name directly in listName when the id is not known.',
      whenNotToUse: 'Do not update a list the user does not own.',
      produces: ['updated list'],
    },
  },
  async (ownerUserId, input) => {
    const { id, listName, ...patch } = input;
    const listId = id ?? (await getListByName(ownerUserId, listName!))?.id ?? null;
    if (!listId) throw new NotFoundError(`List "${listName ?? id}"`);
    return { list: await updateListSummary(ownerUserId, listId, patch) };
  },
);

registerTool(
  {
    name: 'places_list_delete',
    title: 'Delete a Places list',
    description:
      'Deletes a Places list owned by the user. Returns false when not found or not owned.',
    inputSchema: placeListDeleteInputSchema,
    outputSchema: placeListDeleteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    guidance: {
      whenToUse: 'The user explicitly asks to delete a list they own.',
      whenNotToUse: 'Do not delete without confirmation or a resolved list id.',
      dependencies: [{ tool: 'places_lists', reason: 'resolve the list id', provides: ['listId'] }],
      produces: ['removed state'],
    },
    preview: async (ownerUserId, input) => {
      const parsed = placeListDeleteInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const list = await getListById(ownerUserId, parsed.data.id);
      return list && list.isOwnList
        ? { listId: list.id, name: list.name, placeCount: list.places.length }
        : null;
    },
  },
  async (ownerUserId, input) => ({ removed: await deleteList(ownerUserId, input.id) }),
);

registerTool(
  {
    name: 'places_list_containing_place',
    title: 'Find Places lists containing a place',
    description:
      'Lists the Places lists the user owns or collaborates on that contain a given place.',
    inputSchema: placeListContainingInputSchema,
    outputSchema: placeListContainingOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse: 'A place id or Google Maps id is known and the user asks which lists contain it.',
      whenNotToUse: 'Do not use for generic collections membership.',
      dependencies: [
        { tool: 'places_list', reason: 'resolve the place id', provides: ['placeId'] },
      ],
      produces: ['containing lists'],
    },
  },
  async (ownerUserId, input) => ({
    lists: await listsContainingPlace(ownerUserId, input),
  }),
);

registerTool(
  {
    name: 'places_list_remove_collaborator',
    title: 'Remove a Places list collaborator',
    description: 'Removes a collaborator from a Places list the user owns.',
    inputSchema: placeListRemoveCollaboratorInputSchema,
    outputSchema: placeListRemoveCollaboratorOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    guidance: {
      whenToUse: 'A list owner explicitly asks to remove a collaborator from their list.',
      whenNotToUse:
        'Do not remove a collaborator without confirmation or a resolved list id and user id.',
      dependencies: [
        {
          tool: 'places_list_get',
          reason: 'resolve list collaborators',
          provides: ['listId', 'userId'],
        },
      ],
      produces: ['removed state'],
    },
    preview: async (ownerUserId, input) => {
      const parsed = placeListRemoveCollaboratorInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const list = await getListById(ownerUserId, parsed.data.id);
      if (!list || !list.isOwnList) return null;
      const collaborator = list.users.find((user) => user?.id === parsed.data.userId);
      return collaborator
        ? { listId: list.id, list: list.name, userEmail: collaborator.email }
        : null;
    },
  },
  async (ownerUserId, input) => ({
    removed: await removeCollaborator(ownerUserId, input.id, input.userId),
  }),
);

// ── Invites ─────────────────────────────────────────────────────────

registerTool(
  {
    name: 'places_list_sent_invites',
    title: 'List sent Places invites',
    description: 'Lists invites the user has sent to collaborate on their Places lists.',
    inputSchema: invitesListInputSchema,
    outputSchema: invitesListOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse: 'The user asks who they have invited to their place lists.',
      whenNotToUse: 'Do not use for received invites.',
      produces: ['invite ids', 'invited emails', 'invite statuses'],
    },
  },
  async (ownerUserId, input) => {
    const invites = await getSentInvites(ownerUserId, { limit: input.limit });
    return { invites, count: invites.length };
  },
);

registerTool(
  {
    name: 'places_list_received_invites',
    title: 'List received Places invites',
    description: 'Lists pending invites from others to collaborate on their Places lists.',
    inputSchema: receivedInvitesInputSchema,
    outputSchema: invitesListOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse: 'The user asks what list invitations they have waiting.',
      whenNotToUse: 'Do not use for sent invites.',
      produces: ['invite ids', 'tokens', 'inviting lists'],
    },
  },
  async (ownerUserId, input) => {
    const invites = await getReceivedInvitesForOwner(ownerUserId, input);
    return { invites, count: invites.length };
  },
);

registerTool(
  {
    name: 'places_list_create_invite',
    title: 'Invite someone to a Places list',
    description:
      'Invites a person by email to collaborate on a Places list the user owns, by list id or exact list name.',
    inputSchema: placeListCreateInviteInputSchema,
    outputSchema: placeListCreateInviteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: false,
    standaloneWrite: true,
    guidance: {
      whenToUse:
        'A list owner asks to invite someone by email to collaborate on their list. Pass the list name directly in listName when the id is not known.',
      whenNotToUse: 'Do not invite a user to a list they do not own or invent an email.',
      produces: ['invite id', 'invite token'],
    },
  },
  async (ownerUserId, input) => {
    const listId = input.listId ?? (await getListByName(ownerUserId, input.listName!))?.id ?? null;
    if (!listId) throw new NotFoundError(`List "${input.listName ?? input.listId}"`);
    return {
      invite: await createInvite(ownerUserId, listId, input.invitedUserEmail),
    };
  },
);

registerTool(
  {
    name: 'places_list_invites',
    title: 'List invites for a Places list',
    description:
      'Lists invites for one Places list owned by the user. Returns null when the list is not owned.',
    inputSchema: placeListInvitesInputSchema,
    outputSchema: placeListInvitesOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 100,
    guidance: {
      whenToUse: 'A list owner asks who has been invited to a specific list.',
      whenNotToUse: 'Do not use for lists the user does not own.',
      dependencies: [
        { tool: 'places_lists', reason: 'resolve the owned list id', provides: ['listId'] },
      ],
      produces: ['invites for list'],
    },
  },
  async (ownerUserId, input) => ({
    invites: await getInvitesByList(ownerUserId, input.listId, { limit: input.limit }),
  }),
);

registerTool(
  {
    name: 'places_list_delete_invite',
    title: 'Revoke a Places list invite',
    description: 'Deletes an invite from a Places list owned by the user.',
    inputSchema: placeListDeleteInviteInputSchema,
    outputSchema: placeListDeleteInviteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    guidance: {
      whenToUse: 'A list owner explicitly asks to revoke an invite.',
      whenNotToUse: 'Do not revoke without confirmation or a resolved list id and invite id.',
      dependencies: [
        { tool: 'places_list_invites', reason: 'resolve the invite id', provides: ['inviteId'] },
      ],
      produces: ['removed state'],
    },
    preview: async (ownerUserId, input) => {
      const parsed = placeListDeleteInviteInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const [list, invites] = await Promise.all([
        getListById(ownerUserId, parsed.data.listId),
        getInvitesByList(ownerUserId, parsed.data.listId, { limit: 100 }),
      ]);
      const invite = invites?.find((item) => item.id === parsed.data.inviteId);
      return list && invite
        ? { list: list.name, invitedUserEmail: invite.invitedUserEmail, status: invite.status }
        : null;
    },
  },
  async (ownerUserId, input) => ({
    removed: await deleteInvite(ownerUserId, input.listId, input.inviteId),
  }),
);

registerTool(
  {
    name: 'places_list_accept_invite',
    title: 'Accept a Places list invite',
    description:
      'Accepts a pending Places list invite using its list id and token, adding the user as a collaborator.',
    inputSchema: placeListAcceptInviteInputSchema,
    outputSchema: placeListAcceptInviteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: true,
    guidance: {
      whenToUse:
        'The user has a pending invite token from places_list_received_invites and asks to accept it.',
      whenNotToUse: 'Do not invent an invite token.',
      dependencies: [
        {
          tool: 'places_list_received_invites',
          reason: 'resolve the list id and invite token',
          provides: ['listId', 'token'],
        },
      ],
      produces: ['accepted invite', 'collaborator access'],
    },
  },
  async (ownerUserId, input) => ({ invite: await acceptInviteForOwner(ownerUserId, input) }),
);

registerTool(
  {
    name: 'places_list_decline_invite',
    title: 'Decline a Places list invite',
    description: 'Declines a pending Places list invite using its list id and token.',
    inputSchema: placeListDeclineInviteInputSchema,
    outputSchema: placeListDeclineInviteOutputSchema,
    readOnly: false,
    scopes: ['places:write'],
    resultCap: 1,
    destructive: false,
    idempotent: true,
    guidance: {
      whenToUse: 'The user has a pending invite token and asks to decline it.',
      whenNotToUse: 'Do not invent an invite token.',
      dependencies: [
        {
          tool: 'places_list_received_invites',
          reason: 'resolve the list id and invite token',
          provides: ['listId', 'token'],
        },
      ],
      produces: ['declined state'],
    },
  },
  async (ownerUserId, input) => ({
    declined: await declineInviteForOwner(ownerUserId, input),
  }),
);

registerTool(
  {
    name: 'places_invite_preview',
    title: 'Preview a Places list invite',
    description:
      'Returns the public preview of a Places list invite from its token: list name, first item and invited email.',
    inputSchema: invitePreviewInputSchema,
    outputSchema: invitePreviewOutputSchema,
    readOnly: true,
    scopes: ['places:read'],
    resultCap: 1,
    guidance: {
      whenToUse: 'An invite token is known and the user asks what list it is for.',
      whenNotToUse: 'Do not invent an invite token.',
      produces: ['invite preview'],
    },
  },
  async (_ownerUserId, input) => ({ preview: await previewInvite(input.token) }),
);
