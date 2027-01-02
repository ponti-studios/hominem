// Lets iOS open these links in Omiro. The app side is apps/omiro/modules/omiro-system/app.plugin.js
// (the domain) and apps/omiro/app/+native-intent.ts (where each path goes). A public list stays on the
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
