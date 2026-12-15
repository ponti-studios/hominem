export const healthKeys = {
  all: ['health'] as const,
  symptoms: () => [...healthKeys.all, 'symptoms'] as const,
  appointments: () => [...healthKeys.all, 'appointments'] as const,
  kitchen: () => [...healthKeys.all, 'kitchen'] as const,
} as const;
