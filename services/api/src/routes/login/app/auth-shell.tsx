// @jsxImportSource react
import type { ReactNode } from 'react';

import mark from './hominem-mark.webp';

import styles from './auth-shell.module.css';

type AuthAside = {
  headline: string;
  body: string;
  /** Small line pinned to the bottom of the panel; defaults to the current host. */
  footer?: string;
};

const DEFAULT_ASIDE: AuthAside = {
  headline: "One quiet place for the things you're keeping track of.",
  body: 'Notes, tasks and conversations, together. Sign in once and every Hominem app knows who you are.',
};

type AuthShellProps = {
  children: ReactNode;
  /** Wide pages (usage tables) keep a single centered card instead of the split layout. */
  wide?: boolean;
  /** No card, logo or grid: the page draws its own surface (the account page). */
  bare?: boolean;
  aside?: AuthAside;
};

function BrandMark({ className = '' }: { className?: string }) {
  return (
    <a
      aria-label="Hominem"
      className={`inline-flex items-center gap-3 text-[17px] font-semibold tracking-tight text-foreground no-underline hover:opacity-85 ${className}`}
      href="https://hominem.app"
    >
      {/* Monotone's die-cut sticker, the same file the app uses. The white edge
          is part of the art, so it reads as a sticker on the paper. */}
      <img alt="" aria-hidden="true" className="h-10 w-11 object-contain" src={mark} />
      <span>Hominem</span>
    </a>
  );
}

export function AuthShell({ children, wide = false, bare = false, aside }: AuthShellProps) {
  if (bare) {
    return (
      <div className="relative min-h-dvh bg-background px-4 py-10 text-foreground max-sm:py-6">
        {children}
      </div>
    );
  }
  if (wide) {
    return (
      <div className="relative grid min-h-dvh place-items-center overflow-clip bg-background px-4 py-16 text-foreground">
        <div aria-hidden="true" className={styles.authGrid} />
        <div className="relative flex w-full max-w-4xl flex-col items-center gap-6">
          <BrandMark />
          <section
            className={`w-full rounded-lg border border-input bg-card p-10 text-foreground shadow-[0_10px_25px_rgba(0,0,0,0.08)] max-sm:p-8 ${styles.authCard}`}
          >
            {children}
          </section>
        </div>
      </div>
    );
  }

  const copy = aside ?? DEFAULT_ASIDE;
  return (
    <div className="min-h-dvh bg-background text-foreground lg:grid lg:grid-cols-[minmax(360px,520px)_1fr]">
      <aside className="hidden flex-col justify-between bg-secondary p-14 lg:flex">
        <BrandMark />
        <div className="flex flex-col gap-5">
          <h2 className="m-0 font-display text-[52px] font-normal leading-[1.08] tracking-[-0.02em]">
            {copy.headline}
          </h2>
          <p className="m-0 max-w-sm text-base leading-relaxed text-muted-foreground">
            {copy.body}
          </p>
        </div>
        <p className="m-0 text-[13px] text-muted-foreground">
          {copy.footer ?? window.location.host}
        </p>
      </aside>
      <main className="flex min-h-dvh flex-col px-6 pb-8 pt-7 lg:items-center lg:justify-center lg:p-14">
        <BrandMark className="lg:hidden" />
        <div className="flex w-full max-w-[400px] flex-1 flex-col justify-center lg:flex-none">
          {children}
        </div>
        <p className="m-0 text-[13px] text-muted-foreground lg:hidden">{window.location.host}</p>
      </main>
    </div>
  );
}

type AuthHeadingProps = {
  children: ReactNode;
};

export function AuthHeading({ children }: AuthHeadingProps) {
  return <div className="flex flex-col gap-2.5 text-left">{children}</div>;
}

type AuthCardCopyProps = {
  children: ReactNode;
};

export function AuthCardCopy({ children }: AuthCardCopyProps) {
  return <p className="m-0 text-[15px] leading-[1.55] text-muted-foreground">{children}</p>;
}

type AuthContentProps = {
  children: ReactNode;
  wide?: boolean;
};

export function AuthContent({ children, wide = false }: AuthContentProps) {
  return (
    <div
      className={`mx-auto flex w-full flex-col gap-7 text-left ${wide ? 'max-w-4xl' : 'max-w-[400px]'}`}
    >
      {children}
    </div>
  );
}

export function AuthTitle({ children }: AuthCardCopyProps) {
  return (
    <h1 className="m-0 font-display text-4xl font-medium tracking-[-0.02em] text-foreground">
      {children}
    </h1>
  );
}

export function AuthAlert({ children }: AuthCardCopyProps) {
  return (
    <p
      className={`m-0 rounded-[10px] border border-[color-mix(in_srgb,var(--destructive)_35%,transparent)] bg-destructive-subtle px-3.5 py-3 text-sm leading-[1.45] text-destructive-text ${styles.alert}`}
      aria-live="polite"
      role="alert"
    >
      {children}
    </p>
  );
}

export function AuthPrimaryButton(props: {
  children: ReactNode;
  name?: string;
  type?: 'submit' | 'button';
  value?: string;
}) {
  return (
    <button
      className="h-12 w-full cursor-pointer rounded-[10px] border-0 bg-primary text-base font-semibold text-primary-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
      name={props.name}
      type={props.type ?? 'submit'}
      value={props.value}
    >
      {props.children}
    </button>
  );
}

export function AuthOutlineButton(props: {
  children: ReactNode;
  name?: string;
  type?: 'submit' | 'button';
  value?: string;
}) {
  return (
    <button
      className="h-12 w-full cursor-pointer rounded-[10px] border border-input bg-transparent text-base font-medium text-foreground transition-[transform,background-color] duration-150 hover:bg-secondary active:scale-[0.98]"
      name={props.name}
      type={props.type ?? 'submit'}
      value={props.value}
    >
      {props.children}
    </button>
  );
}

export function AuthSecondaryLink(props: { children: ReactNode; href: string }) {
  return (
    <a
      className="m-0 cursor-pointer bg-transparent p-0 text-sm font-medium text-primary no-underline transition-opacity duration-150 hover:underline hover:underline-offset-3 active:opacity-70"
      href={props.href}
    >
      {props.children}
    </a>
  );
}

export function AuthSecondaryButton(props: {
  children: ReactNode;
  name?: string;
  type?: 'submit' | 'button';
  value?: string;
}) {
  return (
    <button
      className="m-0 cursor-pointer bg-transparent p-0 text-sm font-medium text-primary no-underline transition-opacity duration-150 hover:underline hover:underline-offset-3 active:opacity-70"
      name={props.name}
      type={props.type ?? 'submit'}
      value={props.value}
    >
      {props.children}
    </button>
  );
}
