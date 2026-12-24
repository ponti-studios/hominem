import { Outlet, useRouteLoaderData } from 'react-router';

import { AppShell } from '~/components/shell/app-shell';

import type { loader as authenticatedLoader } from './_authenticated';

export default function Layout() {
  const data = useRouteLoaderData<typeof authenticatedLoader>('routes/_authenticated');
  return (
    <AppShell user={data?.user ?? null} variant="page">
      <Outlet />
    </AppShell>
  );
}
