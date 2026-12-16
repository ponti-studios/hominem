export const healthKeys = {
  all: ['health'] as const,
  symptoms: () => [...healthKeys.all, 'symptoms'] as const,
  appointments: () => [...healthKeys.all, 'appointments'] as const,
  kitchen: () => [...healthKeys.all, 'kitchen'] as const,
  weights: () => [...healthKeys.all, 'weights'] as const,
  workouts: () => [...healthKeys.all, 'workouts'] as const,
  healthKitStatus: () => [...healthKeys.all, 'healthkit-status'] as const,
} as const;
