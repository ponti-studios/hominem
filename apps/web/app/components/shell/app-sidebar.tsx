import { BrandMark } from '@ponti-studios/ui/navigation';
import { MessageSquare, Search } from 'lucide-react';
import { NavLink, Link } from 'react-router';

import { AccountMenu } from '~/components/account-menu';
import { ChatConversationList } from '~/components/chat/chat-conversation-list';
import { useChatShell } from '~/components/chat/chat-shell-context';
import { ENABLED_DOMAINS, type Domain } from '~/domains';
import type { User } from '~/lib/auth.server';
import { GO_SEQUENCES } from '~/lib/navigation';
import { cn } from '~/lib/utils';

const SHORTCUT_BY_PATH = Object.fromEntries(
  Object.entries(GO_SEQUENCES).map(([key, path]) => [path, key]),
);

const itemClass =
  'flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors';
const inactiveClass = 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground';
const activeClass = 'bg-secondary text-foreground';

/** Desktop navigation rail. Mobile uses DomainNav + the floating AppDock instead. */
export function AppSidebar({
  activeDomainId,
  pathname,
  user,
  onSearch,
  className,
}: {
  activeDomainId?: Domain['id'];
  pathname: string;
  user: User;
  onSearch: () => void;
  className?: string;
}) {
  const activeDomain = ENABLED_DOMAINS.find((domain) => domain.id === activeDomainId);
  const chatActive = pathname === '/chat' || pathname.startsWith('/chat/');
  const chatShell = useChatShell();

  return (
    <aside
      className={cn(
        'hidden w-64 shrink-0 flex-col border-r border-border bg-card/35 p-3 md:flex',
        className,
      )}
    >
      <Link
        className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-foreground"
        to="/tasks"
        viewTransition
      >
        <BrandMark className="h-7" label="Hominem" />
        <span className="text-sm font-semibold tracking-tight">Hominem</span>
      </Link>

      <button
        aria-label="Search or ask"
        className="mt-3 flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-border bg-background px-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
        onClick={onSearch}
        type="button"
      >
        <Search aria-hidden className="size-4" />
        <span className="flex-1 text-left">Search</span>
        <kbd className="font-mono text-[10px] text-muted-foreground">⌘K</kbd>
      </button>

      <nav aria-label="Main navigation" className="mt-5 flex min-h-0 flex-col gap-1">
        <p className="px-3 pb-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
          Apps
        </p>
        {ENABLED_DOMAINS.map((domain) => {
          const Icon = domain.icon;
          const shortcut = SHORTCUT_BY_PATH[domain.path];
          const active = domain.id === activeDomainId;
          return (
            <NavLink
              aria-current={active ? 'page' : undefined}
              className={cn(itemClass, active ? activeClass : inactiveClass)}
              key={domain.id}
              to={domain.path}
              viewTransition
            >
              <Icon aria-hidden className="size-4.5 shrink-0" />
              <span className="flex-1 truncate">{domain.label}</span>
              {shortcut ? (
                <kbd className="font-mono text-[10px] text-muted-foreground">g {shortcut}</kbd>
              ) : null}
            </NavLink>
          );
        })}
        <NavLink
          aria-current={chatActive ? 'page' : undefined}
          className={cn(itemClass, chatActive ? activeClass : inactiveClass)}
          to="/chat"
          viewTransition
        >
          <MessageSquare aria-hidden className="size-4.5 shrink-0" />
          <span className="flex-1 truncate">Chat</span>
        </NavLink>

        {activeDomain && activeDomain.subNav.length > 0 ? (
          <>
            <p className="px-3 pt-5 pb-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
              {activeDomain.label}
            </p>
            <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
              {activeDomain.subNav.map((item) => (
                <NavLink
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-9 items-center rounded-lg px-3 text-[13px] transition-colors',
                      isActive
                        ? 'bg-muted font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground',
                    )
                  }
                  end={item.end}
                  key={item.path}
                  prefetch="intent"
                  to={item.path}
                  viewTransition
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </>
        ) : null}
        {!chatShell && !activeDomain ? <div className="min-h-0 flex-1" /> : null}
      </nav>

      {chatShell ? (
        <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden border-t border-border pt-4">
          <ChatConversationList />
        </div>
      ) : null}

      <div className="mt-auto flex items-center gap-2.5 border-t border-border pt-3">
        <AccountMenu user={user} />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-foreground">{user.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
        </div>
      </div>
    </aside>
  );
}
