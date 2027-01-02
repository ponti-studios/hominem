import { index, layout, type RouteConfig, route } from '@react-router/dev/routes';

export default [
  route('health', 'routes/health.ts'),
  route('.well-known/apple-app-site-association', 'routes/apple-app-site-association.ts'),

  // Hosted-login shims — the API's hosted /login page owns the OTP surface.
  route('/auth', 'routes/auth/index.tsx'),
  route('/logout', 'routes/auth/logout.tsx'),

  layout('routes/_authenticated.tsx', [
    layout('routes/layout.tsx', [
      index('routes/home.tsx'),
      route('collections', 'routes/collections/collections.tsx'),
      route('collections/shared', 'routes/collections/collections.shared.tsx'),
      route('collections/:collectionId', 'routes/collections/collections.$collectionId.tsx'),
      route('tasks', 'routes/tasks/tasks.tsx'),
      route('tasks/completed', 'routes/tasks/tasks.completed.tsx'),
      route('tasks/all', 'routes/tasks/tasks.all.tsx'),
      route('tasks/:taskId', 'routes/tasks/tasks.$taskId.tsx'),
      route('proactivity', 'routes/proactivity/proactivity.tsx'),

      // Places sub-app (contract in app/domains.tsx)
      route('places', 'routes/places/layout.tsx', [
        index('routes/places/index.tsx'),
        route('lists', 'routes/places/lists.tsx'),
        route('lists/:listId', 'routes/places/lists.$listId.tsx'),
        route('lists/:listId/invites', 'routes/places/lists.$listId.invites.tsx'),
        route(':placeId', 'routes/places/place.tsx'),
        route('invites', 'routes/places/invites.tsx'),
        route('visits', 'routes/places/visits.tsx'),
      ]),

      // Finance sub-app (contract in app/domains.tsx)
      route('finance', 'routes/finance/layout.tsx', [
        index('routes/finance/finance.tsx'),
        route('analytics', 'routes/finance/analytics.tsx'),
        route('analytics/monthly/:month', 'routes/finance/analytics.monthly.$month.tsx'),
        route('accounts', 'routes/finance/accounts.tsx'),
        route('accounts/:id', 'routes/finance/accounts.$id.tsx'),
        route('runway', 'routes/finance/runway.tsx'),
        route('planner', 'routes/finance/planner.tsx'),
        route('affordability', 'routes/finance/affordability.tsx'),
        route('transactions', 'routes/finance/transactions.tsx'),
        route('categories', 'routes/finance/categories.tsx'),
        route('reconcile', 'routes/finance/reconcile.tsx'),
        route('transfers', 'routes/finance/transfers.tsx'),
      ]),

      // Career sub-app (contract in app/domains.tsx)
      route('career', 'routes/career/layout.tsx', [
        index('routes/career/home.tsx'),
        route('onboarding', 'routes/career/onboarding.tsx'),
        route('profile', 'routes/career/profile.tsx'),
        route('work', 'routes/career/work.tsx'),
        route('work/new', 'routes/career/work.new.tsx'),
        route('work/:id', 'routes/career/work.$id.tsx'),
        route('projects', 'routes/career/projects.tsx'),
        route('projects/new', 'routes/career/projects.new.tsx'),
        route('projects/:id', 'routes/career/projects.$id.tsx'),
        route('skills', 'routes/career/skills.tsx'),
        route('testimonials', 'routes/career/testimonials.tsx'),
        route('testimonials/new', 'routes/career/testimonials.new.tsx'),
        route('testimonials/:id', 'routes/career/testimonials.$id.tsx'),
        route('applications', 'routes/career/applications.tsx'),
        route('applications/new', 'routes/career/applications.new.tsx'),
        route('applications/:id', 'routes/career/applications.$id.tsx', [
          index('routes/career/applications.$id._index.tsx'),
          route('timeline', 'routes/career/applications.$id.timeline.tsx'),
          route('notes', 'routes/career/applications.$id.notes.tsx'),
          route('files', 'routes/career/applications.$id.files.tsx'),
          route('resume', 'routes/career/applications.$id.resume.tsx'),
        ]),
      ]),
    ]),
    layout('routes/chat/layout.tsx', [route('chat', 'routes/chat.tsx')]),
    // Redirect-only shims to the API-hosted settings pages — no web layout needed.
    route('settings', 'routes/settings.tsx'),
    route('usage', 'routes/usage.tsx'),
  ]),

  // Public portfolio (stays at /p/:slug, see app/domains.tsx) and Places share links
  layout('routes/public-layout.tsx', [
    route('p/:slug', 'routes/p.$slug.tsx'),
    route('share/invite/:token', 'routes/share/invite.$token.tsx'),
    route('share/list/:listId', 'routes/share/list.$listId.tsx'),
  ]),

  // Catch-all 404 route
  route('*', 'routes/$.tsx'),
] satisfies RouteConfig;
