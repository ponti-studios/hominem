import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, data, useLocation, useNavigate } from 'react-router';

import { PageFrame } from '~/components/design/page-frame';
import { AppDock } from '~/components/shell/app-dock';
import { CommandPalette } from '~/components/shell/command-palette';
import { DomainNav } from '~/components/shell/domain-nav';
import { RouteTransition } from '~/components/shell/route-transition';
import { userContext } from '~/lib/middleware';
import { GO_SEQUENCES, domainForPath } from '~/lib/navigation';
import { cn } from '~/lib/utils';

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
  const scroller = useRef<HTMLElement>(null);

  // Every page shares one scroll container, so a new page starts at the top.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    let pendingGAt: number | null = null;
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
      if (pendingGAt !== null) {
        const elapsed = Date.now() - pendingGAt;
        pendingGAt = null;
        if (elapsed <= 800) {
          const path = GO_SEQUENCES[event.key.toLowerCase()];
          if (path) {
            event.preventDefault();
            void navigate(path, { viewTransition: true });
          }
          return;
        }
      }
      if (event.key.toLowerCase() === 'g' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        pendingGAt = Date.now();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [navigate, paletteOpen]);

  return (
    <div className="flex h-[100svh] min-h-[100svh] w-full flex-col overflow-hidden bg-transparent text-foreground">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <RouteTransition>
          <main className="flex min-h-0 flex-1 flex-col overflow-auto" ref={scroller}>
            <PageFrame className="flex flex-1 flex-col">
              {activeDomain ? <DomainNav domainId={activeDomain.id} /> : null}
              <div
                className={cn(
                  'flex flex-1 flex-col pt-6 sm:pt-8',
                  location.pathname === '/chat' ? 'pb-24' : 'pb-28 sm:pb-32',
                )}
              >
                <Outlet />
              </div>
            </PageFrame>
          </main>
        </RouteTransition>
      </div>

      {user ? (
        <AppDock
          activeDomainId={activeDomain?.id}
          onSearch={openPalette}
          pathname={location.pathname}
          user={user}
        />
      ) : null}

      <CommandPalette onClose={closePalette} open={paletteOpen} />
    </div>
  );
}
