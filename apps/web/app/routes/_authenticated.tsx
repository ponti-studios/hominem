import { Outlet, data } from 'react-router';

import { requireAuthMiddleware, userContext } from '~/lib/middleware';

import type { Route } from './+types/_authenticated';

export const middleware: Route.MiddlewareFunction[] = [
  (args, next) => requireAuthMiddleware(args, next),
];

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext);
  return data({ user });
}

export default function AuthenticatedLayout() {
  return <Outlet />;
}
