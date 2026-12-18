type AppAuthConfig = {
  defaultPostAuthDestination: string;
  allowedDestinations: string[];
};

export const CHAT_AUTH_CONFIG: AppAuthConfig = {
  defaultPostAuthDestination: '/(protected)',
  allowedDestinations: ['/(protected)'],
};
