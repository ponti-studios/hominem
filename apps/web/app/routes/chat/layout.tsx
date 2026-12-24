import { Outlet, useRouteLoaderData } from 'react-router';

import { ChatShellProvider } from '~/components/chat/chat-shell-context';
import { AppShell } from '~/components/shell/app-shell';

import type { loader as authenticatedLoader } from '../_authenticated';

export default function ChatLayout() {
  const data = useRouteLoaderData<typeof authenticatedLoader>('routes/_authenticated');
  return (
    <ChatShellProvider>
      <AppShell user={data?.user ?? null} variant="workspace">
        <Outlet />
      </AppShell>
    </ChatShellProvider>
  );
}
