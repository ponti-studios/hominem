// @jsxImportSource react
import type { ReactNode } from 'react';

import logo from './omiro-logo.png';

import styles from './account-shell.module.css';

const links = [
  { href: '/account', label: 'Account' },
  { href: '/account/usage', label: 'Usage' },
  { href: '/account/upgrade', label: 'Plans' },
  { href: '/account/connections', label: 'Connections' },
  { href: '/account/data', label: 'Data' },
];

export function AccountShell({
  active,
  hidePlans = false,
  children,
}: {
  active: string;
  hidePlans?: boolean;
  children: ReactNode;
}) {
  const visibleLinks = hidePlans ? links.filter((link) => link.href !== '/account/upgrade') : links;
  return (
    <div className={`${styles.root} dark`}>
      <header className={styles.header}>
        <a aria-label="Omiro" className={styles.wordmark} href="/account">
          <img alt="" aria-hidden="true" className={styles.logo} src={logo} />
        </a>
      </header>
      <nav aria-label="Account" className={styles.nav}>
        {visibleLinks.map((link) => (
          <a
            aria-current={
              active === link.href ||
              (link.href === '/account/usage' && active.startsWith('/account/usage/'))
                ? 'page'
                : undefined
            }
            href={link.href}
            key={link.href}
          >
            {link.label}
          </a>
        ))}
      </nav>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
