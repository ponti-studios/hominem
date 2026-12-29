import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type _ListsEndpoint = HonoClient['api']['lists']['$get'];
export type PlaceListsOutput = InferResponseType<_ListsEndpoint, 200>;
export type PlaceList = PlaceListsOutput[number];
export type PlaceListPlace = PlaceList['places'][number];
export type PlaceListUser = PlaceList['users'][number];

type _ListCreateEndpoint = HonoClient['api']['lists']['$post'];
export type PlaceListCreateInput = InferRequestType<_ListCreateEndpoint>['json'];
export type PlaceListCreateOutput = InferResponseType<_ListCreateEndpoint, 201>;

type _ListGetEndpoint = HonoClient['api']['lists'][':id']['$get'];
export type PlaceListDetailOutput = InferResponseType<_ListGetEndpoint, 200>;

type _ListUpdateEndpoint = HonoClient['api']['lists'][':id']['$patch'];
export type PlaceListUpdateInput = InferRequestType<_ListUpdateEndpoint>['json'];
export type PlaceListUpdateOutput = InferResponseType<_ListUpdateEndpoint, 200>;

type _ListDeleteEndpoint = HonoClient['api']['lists'][':id']['$delete'];
export type PlaceListDeleteOutput = InferResponseType<_ListDeleteEndpoint, 200>;

type _ListContainingEndpoint = HonoClient['api']['lists']['containing']['$get'];
export type PlaceListContainingOutput = InferResponseType<_ListContainingEndpoint, 200>;
export type PlaceListContainingItem = PlaceListContainingOutput[number];

type _RemoveCollaboratorEndpoint =
  HonoClient['api']['lists'][':id']['collaborators'][':userId']['$delete'];
export type RemoveCollaboratorOutput = InferResponseType<_RemoveCollaboratorEndpoint, 200>;

type _SentInvitesEndpoint = HonoClient['api']['lists']['invites']['sent']['$get'];
export type SentInvitesOutput = InferResponseType<_SentInvitesEndpoint, 200>;
export type Invite = SentInvitesOutput[number];

type _ReceivedInvitesEndpoint = HonoClient['api']['lists']['invites']['received']['$get'];
export type ReceivedInvitesOutput = InferResponseType<_ReceivedInvitesEndpoint, 200>;

type _AcceptInviteEndpoint = HonoClient['api']['lists']['invites']['accept']['$post'];
export type AcceptInviteInput = InferRequestType<_AcceptInviteEndpoint>['json'];
export type AcceptInviteOutput = InferResponseType<_AcceptInviteEndpoint, 200>;

type _DeclineInviteEndpoint = HonoClient['api']['lists']['invites']['decline']['$post'];
export type DeclineInviteInput = InferRequestType<_DeclineInviteEndpoint>['json'];
export type DeclineInviteOutput = InferResponseType<_DeclineInviteEndpoint, 200>;

type _ListInvitesEndpoint = HonoClient['api']['lists'][':id']['invites']['$get'];
export type ListInvitesOutput = InferResponseType<_ListInvitesEndpoint, 200>;

type _CreateInviteEndpoint = HonoClient['api']['lists'][':id']['invites']['$post'];
export type CreateInviteInput = InferRequestType<_CreateInviteEndpoint>['json'];
export type CreateInviteOutput = InferResponseType<_CreateInviteEndpoint, 201>;

type _DeleteInviteEndpoint = HonoClient['api']['lists'][':id']['invites'][':inviteId']['$delete'];
export type DeleteInviteOutput = InferResponseType<_DeleteInviteEndpoint, 200>;

type _InvitePreviewEndpoint = HonoClient['api']['lists']['invite-preview']['$get'];
export type InvitePreviewOutput = InferResponseType<_InvitePreviewEndpoint, 200>;

type _PublicListEndpoint = HonoClient['api']['lists']['public'][':id']['$get'];
export type PublicPlaceListOutput = InferResponseType<_PublicListEndpoint, 200>;
