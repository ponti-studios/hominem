// Lets iOS open these links in Omiro. Each path is mapped in
// apps/omiro/app/+native-intent.ts. It takes effect once the app carries the associated-domains
// entitlement for this domain, which its App ID must allow first. A public list stays on the
// web, where anyone can see it without an account.
const PATHS = ['/share/invite/*', '/places', '/places/*', '/finance', '/finance/*', '/tasks'];

export function loader() {
  return Response.json({
    applinks: {
      details: [
        {
          appIDs: ['3QHJ2KN8AL.com.pontistudios.hakumi'],
          components: PATHS.map((path) => ({ '/': path })),
        },
      ],
    },
  });
}
