import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { AppDock } from '~/components/shell/app-dock';
import { AppSidebar } from '~/components/shell/app-sidebar';
import { CommandPalette } from '~/components/shell/command-palette';
import { DomainNav } from '~/components/shell/domain-nav';
import { RouteProgress } from '~/components/shell/route-progress';
import type { User } from '~/lib/auth.server';
import { GO_SEQUENCES, domainForPath } from '~/lib/navigation';
import { cn } from '~/lib/utils';

type AppShellProps = {
  user: User | null;
  /** `page` scrolls the document; `workspace` fills the viewport and owns its panes. */
  variant?: 'page' | 'workspace';
  children: React.ReactNode;
};

export function AppShell({ user, variant = 'page', children }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const activeDomain = domainForPath(location.pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const mainRef = useRef<HTMLElement>(null);
  const previousPathname = useRef(location.pathname);
  const workspace = variant === 'workspace';

  useEffect(() => {
    if (previousPathname.current === location.pathname) return;
    previousPathname.current = location.pathname;
    mainRef.current?.focus({ preventScroll: true });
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
    <div
      className={cn(
        'flex w-full bg-background pt-[var(--safe-top)] text-foreground',
        workspace ? 'h-dvh overflow-hidden' : 'min-h-dvh',
      )}
    >
      {user ? (
        <AppSidebar
          activeDomainId={activeDomain?.id}
          className={
            workspace ? 'h-full' : 'sticky top-[var(--safe-top)] h-[calc(100dvh-var(--safe-top))]'
          }
          onSearch={openPalette}
          pathname={location.pathname}
          user={user}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-background"
        >
          Skip to content
        </a>
        <RouteProgress />
        {!workspace && activeDomain ? <DomainNav domainId={activeDomain.id} /> : null}
        <main
          id="main-content"
          tabIndex={-1}
          ref={mainRef}
          className={cn(
            'flex min-h-0 flex-1 flex-col outline-none',
            workspace ? 'overflow-hidden' : undefined,
          )}
        >
          {workspace ? children : <div className="app-page flex flex-1 flex-col">{children}</div>}
        </main>
        {user ? (
          <AppDock
            activeDomainId={activeDomain?.id}
            onSearch={openPalette}
            pathname={location.pathname}
            user={user}
          />
        ) : null}
      </div>
      <CommandPalette onClose={closePalette} open={paletteOpen} />
    </div>
  );
}
