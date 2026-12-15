import { requireNativeModule } from 'expo';

// 'determined' means the permission sheet has been shown. HealthKit hides whether read
// access was granted, so a denial and an empty history look the same.
export type HealthKitStatus = 'unavailable' | 'notDetermined' | 'determined';

export interface NativeWeightSample {
  externalId: string;
  kg: number;
  measuredAtMs: number;
}

export interface NativeWorkoutSample {
  externalId: string;
  activityType: string;
  startedAtMs: number;
  endedAtMs: number;
  durationS: number;
  calories: number | null;
  distanceM: number | null;
}

type OmiroHealthModuleType = {
  isAvailable(): boolean;
  getAuthorizationStatus(): Promise<HealthKitStatus>;
  requestAccess(): Promise<HealthKitStatus>;
  // Oldest first, capped at `limit`. `sinceMs` null reads all history.
  queryWeights(sinceMs: number | null, limit: number): Promise<NativeWeightSample[]>;
  queryWorkouts(sinceMs: number | null, limit: number): Promise<NativeWorkoutSample[]>;
};

export default requireNativeModule<OmiroHealthModuleType>('OmiroHealth');
