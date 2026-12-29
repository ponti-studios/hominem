import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type _PlacesListEndpoint = HonoClient['api']['places']['$get'];
export type PlacesListOutput = InferResponseType<_PlacesListEndpoint, 200>;
export type Place = PlacesListOutput[number];

type _PlaceCreateEndpoint = HonoClient['api']['places']['$post'];
export type PlaceCreateInput = InferRequestType<_PlaceCreateEndpoint>['json'];
export type PlaceCreateOutput = InferResponseType<_PlaceCreateEndpoint, 201>;

type _PlaceGetEndpoint = HonoClient['api']['places'][':id']['$get'];
export type PlaceDetailOutput = InferResponseType<_PlaceGetEndpoint, 200>;

type _PlaceByGoogleEndpoint = HonoClient['api']['places']['by-google'][':googleMapsId']['$get'];
export type PlaceByGoogleOutput = InferResponseType<_PlaceByGoogleEndpoint, 200>;

type _PlaceUpdateEndpoint = HonoClient['api']['places'][':id']['$patch'];
export type PlaceUpdateInput = InferRequestType<_PlaceUpdateEndpoint>['json'];
export type PlaceUpdateOutput = InferResponseType<_PlaceUpdateEndpoint, 200>;

type _PlaceDeleteEndpoint = HonoClient['api']['places'][':id']['$delete'];
export type PlaceDeleteOutput = InferResponseType<_PlaceDeleteEndpoint, 200>;

type _PlaceAddToListsEndpoint = HonoClient['api']['places'][':id']['lists']['$post'];
export type PlaceAddToListsInput = InferRequestType<_PlaceAddToListsEndpoint>['json'];
export type PlaceAddToListsOutput = InferResponseType<_PlaceAddToListsEndpoint, 200>;

type _PlaceRemoveFromListEndpoint =
  HonoClient['api']['places'][':id']['lists'][':listId']['$delete'];
export type PlaceRemoveFromListOutput = InferResponseType<_PlaceRemoveFromListEndpoint, 200>;

type _MyVisitsEndpoint = HonoClient['api']['places']['visits']['$get'];
export type MyVisitsOutput = InferResponseType<_MyVisitsEndpoint, 200>;
export type Visit = MyVisitsOutput[number];

type _PlaceVisitsEndpoint = HonoClient['api']['places'][':id']['visits']['$get'];
export type PlaceVisitsOutput = InferResponseType<_PlaceVisitsEndpoint, 200>;
export type PlaceVisit = PlaceVisitsOutput[number];

type _LogVisitEndpoint = HonoClient['api']['places'][':id']['visits']['$post'];
export type LogVisitInput = InferRequestType<_LogVisitEndpoint>['json'];
export type LogVisitOutput = InferResponseType<_LogVisitEndpoint, 201>;

type _UpdateVisitEndpoint = HonoClient['api']['places']['visits'][':visitId']['$patch'];
export type UpdateVisitInput = InferRequestType<_UpdateVisitEndpoint>['json'];
export type UpdateVisitOutput = InferResponseType<_UpdateVisitEndpoint, 200>;

type _DeleteVisitEndpoint = HonoClient['api']['places']['visits'][':visitId']['$delete'];
export type DeleteVisitOutput = InferResponseType<_DeleteVisitEndpoint, 200>;

type _VisitStatsEndpoint = HonoClient['api']['places'][':id']['visit-stats']['$get'];
export type VisitStatsOutput = InferResponseType<_VisitStatsEndpoint, 200>;
