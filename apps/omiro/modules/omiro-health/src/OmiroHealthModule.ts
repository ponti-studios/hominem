import { requireNativeModule } from 'expo';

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
  queryWeights(sinceMs: number | null, limit: number): Promise<NativeWeightSample[]>;
  queryWorkouts(sinceMs: number | null, limit: number): Promise<NativeWorkoutSample[]>;
};

export default requireNativeModule<OmiroHealthModuleType>('OmiroHealth');
