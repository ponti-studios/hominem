import { DockNav } from '@ponti-studios/ui/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, data, useLocation, useNavigate } from 'react-router';

import { AccountMenu } from '~/components/account-menu';
import { CommandPalette } from '~/components/shell/command-palette';
import { RouteTransition } from '~/components/shell/route-transition';
import { ENABLED_DOMAINS } from '~/domains';
import { userContext } from '~/lib/middleware';
import { GO_SEQUENCES, domainForPath } from '~/lib/navigation';

import type { Route } from './+types/layout';

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext);
  return data({ user });
}

export default function Layout({ loaderData }: Route.ComponentProps) {
  const { user } = loaderData;
  const location = useLocation();
  const navigate = useNavigate();
  const activeDomain = domainForPath(location.pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useEffect(() => {
    let pendingG = false;
    let gSequenceTimer: ReturnType<typeof setTimeout> | undefined;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (typing || paletteOpen) return;
      if (pendingG) {
        pendingG = false;
        clearTimeout(gSequenceTimer);
        const path = GO_SEQUENCES[event.key.toLowerCase()];
        if (path) {
          event.preventDefault();
          void navigate(path, { viewTransition: true });
        }
        return;
      }
      if (event.key.toLowerCase() === 'g' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        pendingG = true;
        gSequenceTimer = setTimeout(() => {
          pendingG = false;
        }, 800);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(gSequenceTimer);
    };
  }, [navigate, paletteOpen]);

  const items = ENABLED_DOMAINS.map((domain) => {
    const Icon = domain.icon;
    return {
      href: domain.path,
      label: domain.label,
      icon: <Icon aria-hidden className="size-5" />,
      active: activeDomain?.id === domain.id,
    };
  });

  return (
    <div className="flex h-[100svh] min-h-[100svh] w-full flex-col overflow-hidden bg-transparent text-foreground">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-24 sm:pb-28">
        <RouteTransition>
          <Outlet />
        </RouteTransition>
      </div>

      {user ? (
        <DockNav
          account={<AccountMenu user={user} />}
          items={items}
          renderLink={(linkProps, item) => <Link to={item.href} {...linkProps} />}
          search={{ label: 'Search or ask', onActivate: openPalette }}
        />
      ) : null}

      <CommandPalette onClose={closePalette} open={paletteOpen} />
    </div>
  );
}
