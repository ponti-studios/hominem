import { BrandMark } from '@ponti-studios/ui/navigation';
import { MessageSquare, Search } from 'lucide-react';
import { useState } from 'react';

import { AccountMenu } from '~/components/account-menu';
import { DockMenuContent, DockMenuItem } from '~/components/shell/dock-menu';
import { DropdownMenu, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { ENABLED_DOMAINS } from '~/domains';
import type { User } from '~/lib/auth.server';
import { GO_SEQUENCES } from '~/lib/navigation';

const SHORTCUT_BY_PATH = Object.fromEntries(
  Object.entries(GO_SEQUENCES).map(([key, path]) => [path, key]),
);

const dockButton =
  'text-muted-foreground hover:bg-secondary/60 hover:text-foreground focus-visible:ring-ring flex size-11 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2';

type AppDockProps = {
  activeDomainId?: string;
  pathname: string;
  user: User;
  onSearch: () => void;
};

/** Three things: search, the logo (opens the apps above it), and the account. */
export function AppDock({ activeDomainId, pathname, user, onSearch }: AppDockProps) {
  // One list at a time: opening either menu closes the other.
  const [menu, setMenu] = useState<'apps' | 'account' | null>(null);
  return (
    <nav
      aria-label="Main navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(var(--spacing-scale-2),env(safe-area-inset-bottom))]"
    >
      <div
        data-dock
        className="border-border bg-card/90 pointer-events-auto flex w-fit items-center gap-2 rounded-full border p-2 shadow-lg backdrop-blur-2xl"
      >
        <button aria-label="Search or ask" className={dockButton} onClick={onSearch} type="button">
          <Search aria-hidden className="size-5" />
        </button>
        <DropdownMenu onOpenChange={(open) => setMenu(open ? 'apps' : null)} open={menu === 'apps'}>
          <DropdownMenuTrigger asChild>
            <button
              aria-label="Open apps"
              className="focus-visible:ring-ring hover:bg-secondary/60 flex size-11 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2 data-[state=open]:bg-secondary"
              type="button"
            >
              <BrandMark className="h-7" label="Apps" />
            </button>
          </DropdownMenuTrigger>
          <DockMenuContent>
            {ENABLED_DOMAINS.map((domain) => {
              const Icon = domain.icon;
              const shortcut = SHORTCUT_BY_PATH[domain.path];
              return (
                <DockMenuItem
                  active={domain.id === activeDomainId}
                  hint={shortcut ? `g ${shortcut}` : undefined}
                  icon={<Icon aria-hidden className="size-5" />}
                  key={domain.id}
                  label={domain.label}
                  to={domain.path}
                />
              );
            })}
            <DockMenuItem
              active={pathname === '/chat' || pathname.startsWith('/chat/')}
              icon={<MessageSquare aria-hidden className="size-5" />}
              label="Chat"
              to="/chat"
            />
          </DockMenuContent>
        </DropdownMenu>
        <div className="flex size-11 items-center justify-center">
          <AccountMenu
            onOpenChange={(open) => setMenu(open ? 'account' : null)}
            open={menu === 'account'}
            user={user}
          />
        </div>
      </div>
    </nav>
  );
}
