// The apps' health types, read off the API routes so they cannot drift from the server.
import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type _Health = HonoClient['api']['health'];

export type HealthSymptom = InferResponseType<_Health['symptoms']['$get'], 200>['symptoms'][number];
export type CreateHealthSymptomInput = InferRequestType<_Health['symptoms']['$post']>['json'];
export type UpdateHealthSymptomInput = InferRequestType<
  _Health['symptoms'][':id']['$patch']
>['json'];

export type HealthAppointment = InferResponseType<
  _Health['appointments']['$get'],
  200
>['appointments'][number];
export type CreateHealthAppointmentInput = InferRequestType<
  _Health['appointments']['$post']
>['json'];

export type KitchenSnapshot = InferResponseType<_Health['kitchen']['$get'], 200>;
export type KitchenStock = KitchenSnapshot['stock'][number];
export type KitchenUnit = KitchenStock['unit'];
export type NewKitchenItemInput = InferRequestType<_Health['kitchen']['items']['$post']>['json'];
export type NewKitchenMealInput = InferRequestType<
  _Health['kitchen']['meals'][':id']['$put']
>['json'];

export type HealthWeight = InferResponseType<
  _Health['healthkit']['weights']['$get'],
  200
>['weights'][number];
export type HealthWorkout = InferResponseType<
  _Health['healthkit']['workouts']['$get'],
  200
>['workouts'][number];
export type HealthKitSyncBatch = InferRequestType<_Health['healthkit']['sync']['$post']>['json'];
export type HealthWeightSample = HealthKitSyncBatch['weights'][number];
export type HealthWorkoutSample = HealthKitSyncBatch['workouts'][number];
export type HealthKitCursor = InferResponseType<_Health['healthkit']['cursor']['$get'], 200>;
