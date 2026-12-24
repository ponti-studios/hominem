import { useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';

import { DOMAINS, type Domain } from '~/domains';
import { cn } from '~/lib/utils';

/**
 * The sections inside a domain, in the domain registry's own order. The dock
 * carries the domains; this carries the pages under the one you're in, so
 * moving from Finance to Transactions doesn't mean opening a menu.
 */
export function DomainNav({ domainId }: { domainId: Domain['id'] }) {
  const domain = DOMAINS.find((candidate) => candidate.id === domainId);
  const list = useRef<HTMLUListElement>(null);
  const { pathname } = useLocation();
  const first = useRef(true);

  // The page you're on sits in the middle of the row, so its neighbours on
  // both sides are in reach. Jumps on first paint, glides after that.
  useLayoutEffect(() => {
    const row = list.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !current) return;
    const a = current.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    const left = row.scrollLeft + (a.left + a.width / 2) - (b.left + b.width / 2);
    row.scrollTo({ left, behavior: first.current ? 'auto' : 'smooth' });
    first.current = false;
  }, [pathname]);

  if (!domain || domain.subNav.length === 0) return null;

  return (
    <nav
      aria-label={domain.label}
      className="sticky top-[var(--safe-top)] z-30 border-b border-border bg-background/85 backdrop-blur md:hidden"
    >
      <ul className="flex items-center gap-1 overflow-x-auto px-[var(--page-gutter)]" ref={list}>
        {domain.subNav.map((item) => (
          <li key={item.path}>
            <NavLink
              className={({ isActive }) =>
                cn(
                  'inline-flex h-11 items-center border-b-2 px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors',
                  isActive
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )
              }
              end={item.end}
              prefetch="intent"
              to={item.path}
              viewTransition
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
