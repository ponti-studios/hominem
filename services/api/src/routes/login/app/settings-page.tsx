// @jsxImportSource react
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import { PlanCard } from './account-billing-page';
import { AccountShell } from './account-shell';
import { apiFetch } from './api';
import { AuthContent, AuthShell } from './auth-shell';
import type { AccountBillingCard, SettingsInit } from './init';

import styles from './settings-page.module.css';

type McpToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
};

type OAuthClient = {
  clientId: string;
  name: string | null;
  uri: string | null;
  icon: string | null;
  scopes: string[];
  authorizedAt: string;
};

type MonthlyUsage = {
  isOverLimit: boolean;
  totalTokens: number;
  limitTokens: number | null;
  percentUsed: number;
  periodStart: string;
  unlimited?: boolean;
};
const usagePeriodFormatter = new Intl.DateTimeFormat('en-US', {
  month: '2-digit',
  year: '2-digit',
});

function formatTokens(amount: number): string {
  return amount >= 1_000_000
    ? `${(amount / 1_000_000).toFixed(1)}M`
    : amount.toLocaleString('en-GB');
}

function formatUsagePeriod(): string {
  const parts = usagePeriodFormatter.formatToParts(new Date());
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  return `${month} '${year}`;
}

function formatPounds(pence: number): string {
  return `£${(Math.max(0, pence) / 100).toFixed(2)}`;
}

type CreditEntry = { kind: 'grant' | 'topup'; amountPence: number; at: string };

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

function formatDay(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : shortDate.format(date);
}

/** "today", "3 days ago", or "never used" for a token's last use. */
function usedLabel(lastUsedAt: string | null, now = Date.now()): string {
  if (!lastUsedAt) return 'never used';
  const days = Math.floor((now - new Date(lastUsedAt).getTime()) / 86_400_000);
  if (days <= 0) return 'used today';
  return days === 1 ? 'used yesterday' : `used ${days} days ago`;
}

function clientLabel(client: OAuthClient): string {
  if (client.name) return client.name;
  try {
    return new URL(client.clientId).host;
  } catch {
    return client.clientId;
  }
}

function getInitials(name: string, fallback: string): string {
  const source = name.trim() || fallback;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SIGN_IN_SCOPES = new Set(['openid', 'profile', 'email']);
const SCOPE_LABELS: Record<string, string> = {
  career: 'Career',
  collections: 'Collections',
  finance: 'Finance',
  health: 'Health',
  mcp: 'MCP',
  media: 'Media',
  memory: 'Memory',
  notes: 'Notes',
  offline_access: 'Offline access',
  people: 'People',
  places: 'Places',
  possessions: 'Possessions',
  social: 'Social',
  tags: 'Tags',
  task: 'Tasks',
  travel: 'Travel',
};

type PermissionGroup = { label: string; levels: string[] };

function humanizeScope(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function permissionGroups(scopes: string[]): PermissionGroup[] {
  const groups = new Map<string, PermissionGroup>();
  for (const raw of scopes) {
    const scope = raw.trim();
    if (!scope || SIGN_IN_SCOPES.has(scope)) continue;
    const [domain, action] = scope.split(':');
    const key = domain || scope;
    const group = groups.get(key) ?? {
      label: SCOPE_LABELS[key] ?? humanizeScope(key),
      levels: [],
    };
    if (action && !group.levels.includes(action)) group.levels.push(action);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function scopeLevel(level: string): 'read' | 'write' | 'other' {
  if (level === 'read') return 'read';
  if (level === 'write') return 'write';
  return 'other';
}

function ScopeLevelBadge({ level }: { level: string }) {
  const kind = scopeLevel(level);
  const label = kind === 'read' ? 'Read' : kind === 'write' ? 'Write' : humanizeScope(level);
  return (
    <span
      aria-label={label}
      className={styles.scopeLevel}
      data-level={kind}
      role="img"
      title={label}
    >
      {kind === 'read' ? (
        <svg aria-hidden="true" className={styles.scopeIcon} fill="none" viewBox="0 0 24 24">
          <path
            d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
        </svg>
      ) : kind === 'write' ? (
        <svg aria-hidden="true" className={styles.scopeIcon} fill="none" viewBox="0 0 24 24">
          <path
            d="M12 20h9"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <path
            d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
        </svg>
      ) : (
        label
      )}
    </span>
  );
}

function PermissionGroups({ scopes, emptyLabel }: { scopes: string[]; emptyLabel?: string }) {
  const groups = permissionGroups(scopes);
  if (groups.length === 0) {
    return emptyLabel ? <span className={styles.tokenMeta}>{emptyLabel}</span> : null;
  }
  return (
    <ul aria-label="Permissions" className={styles.scopeList}>
      {groups.map((group) => (
        <li className={styles.scopeItem} key={group.label}>
          <span className={styles.scopeName}>{group.label}</span>
          {group.levels.map((level) => (
            <ScopeLevelBadge key={level} level={level} />
          ))}
        </li>
      ))}
    </ul>
  );
}

function copyTextLegacy(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  return copied;
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyTextLegacy(text);
    }
  }
  return copyTextLegacy(text);
}

type PanelName = 'credit' | 'tokens' | 'data';
type RowIcon = PanelName | 'plans';
type SheetName = 'credit';
type SaveStatus = { message: string; error?: boolean };

const ICONS: Record<RowIcon, string> = {
  credit: 'M3 7h18v10H3zM3 11h18M7 15h3',
  plans: 'M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3ZM9 8h6M9 12h6M9 16h3',
  tokens: 'M15 7a4 4 0 1 1-3.5 6L4 20.5V17h3v-3h3l1.5-1.5A4 4 0 0 1 15 7Z',
  data: 'M12 4v10m0 0-4-4m4 4 4-4M5 19h14',
};

function accountSectionPath(section: SettingsInit['section']): string {
  if (section === 'connections') return '/account/connections';
  if (section === 'data') return '/account/data';
  return '/account';
}

function settingsTitle(section: SettingsInit['section']): string {
  if (section === 'data') return 'Your data';
  return 'Account';
}

function embeddedSectionSheet(section: SettingsInit['section']): PanelName | null {
  if (section === 'connections') return 'tokens';
  if (section === 'data') return 'data';
  return null;
}

function sheetTitle(creditUrl: string | null): string {
  return creditUrl ? 'Credit' : 'AI usage';
}

function buildSettingsRows(input: {
  creditUrl: string | null;
  creditPence: number | null;
  usage: MonthlyUsage | undefined;
  tokenCount: number;
}): { icon: RowIcon; label: string; value: string }[] {
  const creditValue = input.creditPence === null ? '' : formatPounds(input.creditPence);
  const usageValue = input.usage ? `${formatTokens(input.usage.totalTokens)} tokens` : '';
  return [
    {
      icon: 'credit',
      label: input.creditUrl ? 'Credit' : 'AI usage',
      value: input.creditUrl ? creditValue : usageValue,
    },
    { icon: 'plans', label: 'Plans', value: '' },
    {
      icon: 'tokens',
      label: 'Connected assistants',
      value: input.tokenCount ? String(input.tokenCount) : 'None',
    },
    { icon: 'data', label: 'Your data', value: '' },
  ];
}

function NavRow({
  icon,
  label,
  value,
  last,
  onOpen,
  href,
}: {
  icon: RowIcon;
  label: string;
  value: string;
  last?: boolean;
  onOpen: () => void;
  href?: string;
}) {
  const content = (
    <>
      <span aria-hidden="true" className={styles.iconTile}>
        <svg fill="none" height="18" viewBox="0 0 24 24" width="18">
          <path
            d={ICONS[icon]}
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          />
        </svg>
      </span>
      <span className={styles.navLabel}>{label}</span>
      <span className={styles.navValue}>{value}</span>
      <span aria-hidden="true" className={styles.chevron}>
        ›
      </span>
    </>
  );
  const className = styles.navRow;
  const ariaLabel = value ? `${label}: ${value}` : label;

  return href ? (
    <a aria-label={ariaLabel} className={className} data-last={last ? true : undefined} href={href}>
      {content}
    </a>
  ) : (
    <button
      aria-label={ariaLabel}
      className={className}
      data-last={last ? true : undefined}
      onClick={onOpen}
      type="button"
    >
      {content}
    </button>
  );
}

/** A panel that rises over the account home, like a Thames settings sheet. */
function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClick = (event: MouseEvent) => {
      if (event.target === dialog) onClose();
    };
    dialog.addEventListener('click', handleClick);
    return () => dialog.removeEventListener('click', handleClick);
  }, [onClose]);

  return (
    <dialog
      aria-label={title}
      className={styles.sheet}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <div className={styles.grab} />
      <div className={styles.sheetHead}>
        <h3 className={styles.sheetTitle}>{title}</h3>
        <button className={styles.doneButton} onClick={onClose} type="button">
          Done
        </button>
      </div>
      <div className={styles.sheetBody}>{children}</div>
    </dialog>
  );
}

function ProfilePanel({
  email,
  initials,
  nameInput,
  nameChanged,
  saveStatus,
  onNameChange,
  onSave,
}: {
  email: string;
  initials: string;
  nameInput: string;
  nameChanged: boolean;
  saveStatus: SaveStatus | null;
  onNameChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <section aria-label="Profile" className={`${styles.section} ${styles.profile}`}>
      <div className={styles.identityRow}>
        <span aria-hidden="true" className={styles.avatar}>
          {initials}
        </span>
        <input
          aria-label="Name"
          className={styles.nameInput}
          placeholder="Your name"
          spellCheck={false}
          type="text"
          value={nameInput}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </div>
      <p className={styles.email}>{email || 'Not available'}</p>
      <div className={styles.saveRow}>
        <button className={styles.saveButton} hidden={!nameChanged} onClick={onSave} type="button">
          Save
        </button>
        <p
          className={styles.saveStatus}
          data-error={saveStatus?.error ? true : undefined}
          hidden={!saveStatus && !nameChanged}
        >
          {saveStatus?.message ?? ''}
        </p>
      </div>
    </section>
  );
}

function CreditSummaryPanel({
  creditUrl,
  creditPence,
  lastAdded,
  historyEntries,
}: {
  creditUrl: string;
  creditPence: number | null;
  lastAdded: CreditEntry | undefined;
  historyEntries: CreditEntry[] | undefined;
}) {
  const lastAddedCopy =
    lastAdded && lastAdded.kind === 'topup'
      ? `Last added ${formatPounds(lastAdded.amountPence)} on ${formatDay(lastAdded.at)} · `
      : '';
  return (
    <section className={`${styles.section} w-full`}>
      <p className={styles.bigAmount}>{creditPence === null ? '—' : formatPounds(creditPence)}</p>
      <p className={styles.mcpCopy}>
        {lastAddedCopy}
        Doesn’t expire. Works in Thames.
      </p>
      <a
        className={`${styles.saveButton} ${styles.primaryButton} ${styles.linkButton}`}
        href={creditUrl}
      >
        Add credit
      </a>
      {historyEntries?.length ? (
        <details className={styles.payments}>
          <summary>Payments</summary>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>What</th>
                <th>Credit</th>
              </tr>
            </thead>
            <tbody>
              {historyEntries.map((entry) => (
                <tr key={`${entry.at}-${entry.kind}`}>
                  <td>{formatDay(entry.at)}</td>
                  <td>{entry.kind === 'grant' ? 'Free credit' : 'Top-up'}</td>
                  <td>{formatPounds(entry.amountPence)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.mcpCopy}>Receipts are emailed by Stripe.</p>
        </details>
      ) : null}
    </section>
  );
}

function UsageSummaryPanel({
  usage,
  percent,
}: {
  usage: MonthlyUsage | undefined;
  percent: number;
}) {
  const usageLimitCopy = usage
    ? usage.unlimited
      ? 'No monthly cap · admin access'
      : `of ${formatTokens(usage.limitTokens ?? 0)} tokens · ${percent.toFixed(0)}%`
    : '\u00a0';
  const usageResetCopy = usage?.unlimited
    ? 'Unlimited Osmium access. Your AI usage does not pause.'
    : usage?.isOverLimit
      ? "You've reached this month's free AI usage limit. It resets at the start of next month."
      : 'Resets at the start of next month.';
  return (
    <section className={`${styles.section} w-full`} data-settings-usage>
      <p className={styles.sectionLabel}>AI usage · {formatUsagePeriod()}</p>
      <div className={styles.usageSummary}>
        <p className={styles.usageAmount}>{usage ? formatTokens(usage.totalTokens) : '—'}</p>
        <p className={styles.usageLimit}>{usageLimitCopy}</p>
      </div>
      <div aria-hidden="true" className={styles.usageBar}>
        <div className={styles.usageBarFill} style={{ width: `${percent}%` }} />
      </div>
      <p className={styles.usageReset} data-over-limit={usage?.isOverLimit ? true : undefined}>
        {usageResetCopy}
      </p>
      <a
        className="text-sm font-medium text-primary no-underline hover:underline hover:underline-offset-3"
        href="/account/usage/ai"
      >
        Usage details →
      </a>
    </section>
  );
}

function CreditPanel({
  creditUrl,
  creditPence,
  lastAdded,
  historyEntries,
  usage,
  percent,
}: {
  creditUrl: string | null;
  creditPence: number | null;
  lastAdded: CreditEntry | undefined;
  historyEntries: CreditEntry[] | undefined;
  usage: MonthlyUsage | undefined;
  percent: number;
}) {
  return creditUrl ? (
    <CreditSummaryPanel
      creditPence={creditPence}
      creditUrl={creditUrl}
      historyEntries={historyEntries}
      lastAdded={lastAdded}
    />
  ) : (
    <UsageSummaryPanel percent={percent} usage={usage} />
  );
}

function ConnectedClientsSection({
  clients,
  clientRevokeAsk,
  revokePending,
  onAskRevoke,
  onConfirmRevoke,
}: {
  clients: OAuthClient[] | undefined;
  clientRevokeAsk: string | null;
  revokePending: boolean;
  onAskRevoke: (clientId: string) => void;
  onConfirmRevoke: (clientId: string) => void;
}) {
  if (!clients?.length) return null;
  return (
    <section aria-labelledby="connected-apps-title" className={`${styles.section} ${styles.panel}`}>
      <h2 className={styles.panelTitle} id="connected-apps-title">
        Connected apps
      </h2>
      <p className={styles.mcpCopy}>
        Apps you signed in to with Hominem. Revoking cuts off access right away; an app may keep
        working for up to an hour on what it already has.
      </p>
      <ul className={styles.tokenList}>
        {clients.map((client) => (
          <li className={styles.tokenItem} key={client.clientId}>
            <div className={styles.tokenIdentity}>
              <span className={styles.tokenName}>{clientLabel(client)}</span>
              <span className={styles.tokenMeta}>Connected {formatDay(client.authorizedAt)}</span>
              <PermissionGroups emptyLabel="No data permissions" scopes={client.scopes} />
            </div>
            {clientRevokeAsk === client.clientId ? (
              <button
                className={styles.tokenRevoke}
                disabled={revokePending}
                onClick={() => onConfirmRevoke(client.clientId)}
                type="button"
              >
                Confirm
              </button>
            ) : (
              <button
                className={styles.tokenRevoke}
                onClick={() => onAskRevoke(client.clientId)}
                type="button"
              >
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TokensListSection({
  tokens,
  revokeAsk,
  revokePending,
  onAskRevoke,
  onConfirmRevoke,
}: {
  tokens: McpToken[] | undefined;
  revokeAsk: string | null;
  revokePending: boolean;
  onAskRevoke: (tokenId: string) => void;
  onConfirmRevoke: (tokenId: string) => void;
}) {
  if (!tokens?.length) return null;
  return (
    <ul className={styles.tokenList}>
      {tokens.map((token) => (
        <li className={styles.tokenItem} key={token.id}>
          <div className={styles.tokenIdentity}>
            <span className={styles.tokenName}>{token.name}</span>
            <span className={styles.tokenMeta}>
              {token.tokenPrefix}… · {token.scopes.length === 0 ? 'All scopes' : 'Scoped access'} ·{' '}
              {usedLabel(token.lastUsedAt)}
            </span>
            {token.scopes.length > 0 ? <PermissionGroups scopes={token.scopes} /> : null}
          </div>
          {revokeAsk === token.id ? (
            <button
              className={styles.tokenRevoke}
              disabled={revokePending}
              onClick={() => onConfirmRevoke(token.id)}
              type="button"
            >
              Confirm
            </button>
          ) : (
            <button
              className={styles.tokenRevoke}
              onClick={() => onAskRevoke(token.id)}
              type="button"
            >
              Revoke
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function TokenCreateSection({
  createOpen,
  tokenName,
  tokenStatus,
  revealedToken,
  copyLabel,
  tokenInputRef,
  tokenValueRef,
  createPending,
  onToggleCreate,
  onTokenNameChange,
  onCreate,
  onCopy,
}: {
  createOpen: boolean;
  tokenName: string;
  tokenStatus: SaveStatus | null;
  revealedToken: string | null;
  copyLabel: string;
  tokenInputRef: RefObject<HTMLInputElement | null>;
  tokenValueRef: RefObject<HTMLElement | null>;
  createPending: boolean;
  onToggleCreate: () => void;
  onTokenNameChange: (value: string) => void;
  onCreate: (value: string) => void;
  onCopy: () => void;
}) {
  return (
    <>
      <div className={styles.tokenCreateHeader}>
        <button className={styles.tokenAddButton} onClick={onToggleCreate} type="button">
          {createOpen ? 'Cancel' : '+ Add token'}
        </button>
      </div>

      <div className={styles.tokenCreateWrap} data-open={createOpen ? true : undefined}>
        <div className={styles.tokenCreateRow}>
          <input
            aria-label="Token name"
            autoFocus={createOpen}
            className={styles.tokenNameInput}
            placeholder="Token name"
            ref={tokenInputRef}
            spellCheck={false}
            type="text"
            value={tokenName}
            onChange={(event) => onTokenNameChange(event.target.value)}
          />
          <button
            className={styles.saveButton}
            disabled={createPending}
            onClick={() => onCreate(tokenName)}
            type="button"
          >
            Create token
          </button>
        </div>
      </div>

      <p
        className={styles.saveStatus}
        data-error={tokenStatus?.error ? true : undefined}
        hidden={!tokenStatus}
      >
        {tokenStatus?.message ?? ''}
      </p>
      <div className={styles.tokenReveal} hidden={!revealedToken}>
        <p className={styles.mcpCopy}>Copy this token now — it won't be shown again.</p>
        <div className={styles.tokenRevealRow}>
          <code className={styles.tokenCode} ref={tokenValueRef}>
            {revealedToken ?? ''}
          </code>
          <button className={styles.saveButton} onClick={onCopy} type="button">
            {copyLabel}
          </button>
        </div>
      </div>
    </>
  );
}

function TokensPanel({
  clients,
  tokens,
  clientRevokeAsk,
  revokeAsk,
  revokeTokenPending,
  revokeClientPending,
  createOpen,
  tokenName,
  tokenStatus,
  revealedToken,
  copyLabel,
  createTokenPending,
  tokenInputRef,
  tokenValueRef,
  onAskClientRevoke,
  onConfirmClientRevoke,
  onAskTokenRevoke,
  onConfirmTokenRevoke,
  onToggleCreate,
  onTokenNameChange,
  onCreateToken,
  onCopy,
}: {
  clients: OAuthClient[] | undefined;
  tokens: McpToken[] | undefined;
  clientRevokeAsk: string | null;
  revokeAsk: string | null;
  revokeTokenPending: boolean;
  revokeClientPending: boolean;
  createOpen: boolean;
  tokenName: string;
  tokenStatus: SaveStatus | null;
  revealedToken: string | null;
  copyLabel: string;
  createTokenPending: boolean;
  tokenInputRef: RefObject<HTMLInputElement | null>;
  tokenValueRef: RefObject<HTMLElement | null>;
  onAskClientRevoke: (clientId: string) => void;
  onConfirmClientRevoke: (clientId: string) => void;
  onAskTokenRevoke: (tokenId: string) => void;
  onConfirmTokenRevoke: (tokenId: string) => void;
  onToggleCreate: () => void;
  onTokenNameChange: (value: string) => void;
  onCreateToken: (value: string) => void;
  onCopy: () => void;
}) {
  return (
    <>
      <ConnectedClientsSection
        clientRevokeAsk={clientRevokeAsk}
        clients={clients}
        onAskRevoke={onAskClientRevoke}
        onConfirmRevoke={onConfirmClientRevoke}
        revokePending={revokeClientPending}
      />
      <section
        aria-labelledby="personal-tokens-title"
        className={`${styles.section} ${styles.panel}`}
      >
        <h2 className={styles.panelTitle} id="personal-tokens-title">
          Personal tokens
        </h2>
        <p className={styles.mcpCopy}>
          Let Muse, Claude or ChatGPT reach your data with a personal token. A token is shown once,
          when you make it.
        </p>
        <TokensListSection
          onAskRevoke={onAskTokenRevoke}
          onConfirmRevoke={onConfirmTokenRevoke}
          revokeAsk={revokeAsk}
          revokePending={revokeTokenPending}
          tokens={tokens}
        />
        <TokenCreateSection
          copyLabel={copyLabel}
          createOpen={createOpen}
          createPending={createTokenPending}
          onCopy={onCopy}
          onCreate={onCreateToken}
          onToggleCreate={onToggleCreate}
          onTokenNameChange={onTokenNameChange}
          revealedToken={revealedToken}
          tokenInputRef={tokenInputRef}
          tokenName={tokenName}
          tokenStatus={tokenStatus}
          tokenValueRef={tokenValueRef}
        />
      </section>
    </>
  );
}

function DataPanel({
  creditUrl,
  deleteOpen,
  deleteEmail,
  deleteError,
  email,
  deletePending,
  onToggleDelete,
  onDeleteEmailChange,
  onDelete,
}: {
  creditUrl: string | null;
  deleteOpen: boolean;
  deleteEmail: string;
  deleteError: string | null;
  email: string;
  deletePending: boolean;
  onToggleDelete: () => void;
  onDeleteEmailChange: (value: string) => void;
  onDelete: () => void;
}) {
  const deleteDisabled = deletePending || deleteEmail.trim().toLowerCase() !== email.toLowerCase();
  return (
    <section className={`${styles.section} w-full`}>
      {creditUrl ? (
        <p className={styles.mcpCopy}>
          Memory and saved conversations are managed in the Thames app, under Settings.
        </p>
      ) : null}
      <div className={styles.actionRow}>
        <a className={`${styles.saveButton} ${styles.linkButton}`} href="/auth/settings/export">
          Download my data
        </a>
        <button
          className={`${styles.saveButton} ${styles.dangerText}`}
          onClick={onToggleDelete}
          type="button"
        >
          {deleteOpen ? 'Cancel' : 'Delete my account'}
        </button>
      </div>
      {deleteOpen ? (
        <div className={styles.deleteBox}>
          <p className={styles.mcpCopy}>
            This removes your memory, saved conversations, tokens and any credit left. Credit isn’t
            refunded. It can’t be undone. Type your email to confirm.
          </p>
          <div className={styles.tokenCreateRow}>
            <input
              aria-label="Your email"
              autoCapitalize="none"
              autoComplete="off"
              className={styles.tokenNameInput}
              placeholder={email}
              spellCheck={false}
              type="email"
              value={deleteEmail}
              onChange={(event) => onDeleteEmailChange(event.target.value)}
            />
            <button
              className={`${styles.saveButton} ${styles.dangerText}`}
              disabled={deleteDisabled}
              onClick={onDelete}
              type="button"
            >
              {deletePending ? 'Deleting…' : 'Delete'}
            </button>
          </div>
          <p className={styles.saveStatus} data-error hidden={!deleteError}>
            {deleteError ?? ''}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function CreditHero({ creditUrl, creditPence }: { creditUrl: string; creditPence: number | null }) {
  return (
    <>
      <div>
        <p className={styles.heroLabel}>Credit</p>
        <p className={styles.bigAmount}>{creditPence === null ? '—' : formatPounds(creditPence)}</p>
        <p className={styles.heroNote}>Doesn’t expire. Works in Thames.</p>
      </div>
      <a className={styles.addButton} href={creditUrl}>
        Add credit
      </a>
    </>
  );
}

function AccountHero({
  profile,
  creditUrl,
  creditPence,
}: {
  profile: ReactNode;
  creditUrl: string | null;
  creditPence: number | null;
}) {
  return (
    <section className={styles.hero}>
      {profile}
      {creditUrl ? <CreditHero creditPence={creditPence} creditUrl={creditUrl} /> : null}
    </section>
  );
}

function SettingsHome({
  profile,
  currentPlan,
  creditUrl,
  creditPence,
  rows,
  embedded,
  loginNextUrl,
  onOpenSheet,
}: {
  profile: ReactNode;
  currentPlan: AccountBillingCard | null;
  creditUrl: string | null;
  creditPence: number | null;
  rows: { icon: RowIcon; label: string; value: string }[];
  embedded: boolean;
  loginNextUrl: string;
  onOpenSheet: (sheet: SheetName) => void;
}) {
  const planLink =
    currentPlan && currentPlan.key !== 'osmium'
      ? {
          href: '/account/upgrade',
          label: currentPlan.key === 'taster' ? 'Upgrade' : 'Change plan',
        }
      : undefined;
  return (
    <>
      <AccountHero creditPence={creditPence} creditUrl={creditUrl} profile={profile} />
      {currentPlan ? (
        <PlanCard card={currentPlan} standalone {...(planLink ? { planLink } : {})} />
      ) : null}
      <div className={styles.card}>
        {rows.map((row, index) => (
          <NavRow
            href={
              row.icon === 'tokens'
                ? '/account/connections'
                : row.icon === 'plans'
                  ? '/account/upgrade'
                  : row.icon === 'data'
                    ? '/account/data'
                    : row.icon === 'credit' && !creditUrl
                      ? '/account/usage/ai'
                      : undefined
            }
            icon={row.icon}
            key={row.icon}
            label={row.label}
            last={index === rows.length - 1}
            onOpen={() => {
              if (row.icon === 'credit') onOpenSheet(row.icon);
            }}
            value={row.value}
          />
        ))}
      </div>
      {embedded ? null : (
        <form action="/logout" method="post">
          <input name="next" type="hidden" value={loginNextUrl} />
          <button className={styles.signOut} type="submit">
            Sign out
          </button>
        </form>
      )}
    </>
  );
}

function useSettingsController(input: { name: string; creditUrl: string | null }) {
  const { name, creditUrl } = input;
  const queryClient = useQueryClient();

  const [nameInput, setNameInput] = useState(name);
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);
  const [tokenName, setTokenName] = useState('');
  const [tokenStatus, setTokenStatus] = useState<SaveStatus | null>(null);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copyLabel, setCopyLabel] = useState('Copy');
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeAsk, setRevokeAsk] = useState<string | null>(null);
  const [clientRevokeAsk, setClientRevokeAsk] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const tokenValueRef = useRef<HTMLElement | null>(null);

  const usageQuery = useQuery({
    queryKey: ['usage', 'monthly'],
    queryFn: () => apiFetch<MonthlyUsage>('/api/usage/monthly/v2'),
  });

  const historyQuery = useQuery({
    queryKey: ['credit-history'],
    queryFn: () => apiFetch<{ entries: CreditEntry[] }>('/auth/settings/credit-history'),
    enabled: Boolean(creditUrl),
  });

  const tokensQuery = useQuery({
    queryKey: ['mcp-tokens'],
    queryFn: () => apiFetch<{ tokens: McpToken[] }>('/auth/settings/mcp-tokens'),
  });

  const clientsQuery = useQuery({
    queryKey: ['oauth-clients'],
    queryFn: () => apiFetch<{ clients: OAuthClient[] }>('/auth/settings/oauth-clients'),
  });

  // A raw token value must never survive navigation — clear the reveal on
  // every mount and on bfcache restore (Safari restores DOM state).
  useEffect(() => {
    setRevealedToken(null);
    setCopyLabel('Copy');
    const onPageshow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setRevealedToken(null);
        setCopyLabel('Copy');
      }
    };
    window.addEventListener('pageshow', onPageshow);
    return () => window.removeEventListener('pageshow', onPageshow);
  }, []);

  const saveName = useMutation({
    mutationFn: async () => {
      const response = await fetch('/auth/settings/profile', {
        method: 'POST',
        body: new URLSearchParams({ name: nameInput.trim() }),
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      });
      if (!response.ok) {
        const body: { error?: string } | null = await response.json().catch(() => null);
        throw new Error(body?.error ?? 'Could not save name.');
      }
    },
    onSuccess: () => {
      setSaveStatus({ message: 'Saved' });
      void queryClient.invalidateQueries();
    },
    onError: (error: Error) => {
      setSaveStatus({ message: error.message, error: true });
    },
  });

  const createToken = useMutation({
    mutationFn: (tokenNameValue: string) =>
      apiFetch<McpToken & { token: string }>('/auth/settings/mcp-tokens', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: tokenNameValue }),
      }),
    onSuccess: (created) => {
      setRevealedToken(created.token);
      setCopyLabel('Copy');
      setTokenName('');
      setCreateOpen(false);
      setTokenStatus(null);
      void queryClient.invalidateQueries({ queryKey: ['mcp-tokens'] });
    },
    onError: (error: Error) => {
      setTokenStatus({ message: error.message, error: true });
    },
  });

  const deleteAccount = useMutation({
    mutationFn: () =>
      apiFetch<{ deleted: boolean }>('/auth/settings/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: deleteEmail }),
      }),
    onSuccess: () => {
      setDeleted(true);
      void queryClient.invalidateQueries();
    },
    onError: (error: Error) => setDeleteError(error.message),
  });

  const revokeToken = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ revoked: boolean }>(`/auth/settings/mcp-tokens/${id}/revoke`, { method: 'POST' }),
    onSuccess: () => {
      setRevokeAsk(null);
      void queryClient.invalidateQueries({ queryKey: ['mcp-tokens'] });
    },
    onError: (error: Error) => {
      setTokenStatus({ message: error.message, error: true });
    },
  });

  const revokeClient = useMutation({
    mutationFn: (clientId: string) =>
      apiFetch<{ revoked: boolean }>('/auth/settings/oauth-clients/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientId }),
      }),
    onSuccess: () => {
      setClientRevokeAsk(null);
      void queryClient.invalidateQueries({ queryKey: ['oauth-clients'] });
    },
    onError: (error: Error) => {
      setClientRevokeAsk(null);
      setTokenStatus({ message: error.message, error: true });
    },
  });

  const handleCopy = async () => {
    if (!revealedToken) return;
    const copied = await copyToClipboard(revealedToken);
    if (copied) {
      setCopyLabel('Copied');
      setTimeout(() => setCopyLabel('Copy'), 1500);
    } else {
      setTokenStatus({ message: 'Copy failed — select the token text manually.', error: true });
    }
  };
  return {
    nameInput,
    setNameInput,
    saveStatus,
    setSaveStatus,
    tokenName,
    setTokenName,
    tokenStatus,
    setTokenStatus,
    revealedToken,
    copyLabel,
    createOpen,
    setCreateOpen,
    revokeAsk,
    setRevokeAsk,
    clientRevokeAsk,
    setClientRevokeAsk,
    deleteOpen,
    setDeleteOpen,
    deleteEmail,
    setDeleteEmail,
    deleteError,
    setDeleteError,
    deleted,
    sheet,
    setSheet,
    tokenInputRef,
    tokenValueRef,
    usageQuery,
    historyQuery,
    tokensQuery,
    clientsQuery,
    saveName,
    createToken,
    deleteAccount,
    revokeToken,
    revokeClient,
    handleCopy,
  };
}

export function SettingsPage({
  user,
  loginNextUrl,
  creditUrl,
  creditPence,
  currentPlan,
  unlimitedPlan,
  embedded,
  section,
}: SettingsInit) {
  const name = user.name ?? '';
  const email = user.email ?? '';
  const initials = getInitials(name, email);
  const {
    nameInput,
    setNameInput,
    saveStatus,
    setSaveStatus,
    tokenName,
    setTokenName,
    tokenStatus,
    setTokenStatus,
    revealedToken,
    copyLabel,
    createOpen,
    setCreateOpen,
    revokeAsk,
    setRevokeAsk,
    clientRevokeAsk,
    setClientRevokeAsk,
    deleteOpen,
    setDeleteOpen,
    deleteEmail,
    setDeleteEmail,
    deleteError,
    setDeleteError,
    deleted,
    sheet,
    setSheet,
    tokenInputRef,
    tokenValueRef,
    usageQuery,
    historyQuery,
    tokensQuery,
    clientsQuery,
    saveName,
    createToken,
    deleteAccount,
    revokeToken,
    revokeClient,
    handleCopy,
  } = useSettingsController({ name, creditUrl });

  const usage = usageQuery.data;
  const percent = usage && !usage.unlimited ? usage.percentUsed : 0;
  const nameChanged = nameInput.trim() !== name;
  const lastAdded = historyQuery.data?.entries[0];

  if (deleted) {
    return (
      <AuthShell>
        <AuthContent wide>
          <div className="w-full text-left">
            <h2 className="m-0 text-3xl font-semibold text-foreground">Account deleted</h2>
            <p className={styles.mcpCopy}>
              Your account and what it kept are gone. You can close this window.
            </p>
          </div>
        </AuthContent>
      </AuthShell>
    );
  }

  const tokenCount =
    (tokensQuery.data?.tokens.filter((token) => !token.revokedAt).length ?? 0) +
    (clientsQuery.data?.clients.length ?? 0);
  const hidePlans = unlimitedPlan || currentPlan?.key === 'osmium';
  const rows = buildSettingsRows({
    creditUrl,
    creditPence,
    usage,
    tokenCount,
  }).filter((row) => !(hidePlans && row.icon === 'plans'));
  const profilePanel = (
    <ProfilePanel
      email={email}
      initials={initials}
      nameChanged={nameChanged}
      nameInput={nameInput}
      onNameChange={(value) => {
        setNameInput(value);
        setSaveStatus(null);
      }}
      onSave={() => saveName.mutate()}
      saveStatus={saveStatus}
    />
  );
  const sheetBodies: Record<PanelName, ReactNode> = {
    credit: (
      <CreditPanel
        creditPence={creditPence}
        creditUrl={creditUrl}
        historyEntries={historyQuery.data?.entries}
        lastAdded={lastAdded}
        percent={percent}
        usage={usage}
      />
    ),
    tokens: (
      <TokensPanel
        clientRevokeAsk={clientRevokeAsk}
        clients={clientsQuery.data?.clients}
        copyLabel={copyLabel}
        createOpen={createOpen}
        createTokenPending={createToken.isPending}
        onAskClientRevoke={setClientRevokeAsk}
        onAskTokenRevoke={setRevokeAsk}
        onConfirmClientRevoke={(clientId) => revokeClient.mutate(clientId)}
        onConfirmTokenRevoke={(id) => revokeToken.mutate(id)}
        onCopy={handleCopy}
        onCreateToken={(value) => {
          const trimmed = value.trim();
          if (!trimmed) {
            setTokenStatus({ message: 'Enter a name for the token.', error: true });
            return;
          }
          createToken.mutate(trimmed);
        }}
        onToggleCreate={() => setCreateOpen((open) => !open)}
        onTokenNameChange={(value) => {
          setTokenName(value);
          setTokenStatus(null);
        }}
        revealedToken={revealedToken}
        revokeAsk={revokeAsk}
        revokeClientPending={revokeClient.isPending}
        revokeTokenPending={revokeToken.isPending}
        tokenInputRef={tokenInputRef}
        tokenName={tokenName}
        tokenStatus={tokenStatus}
        tokenValueRef={tokenValueRef}
        tokens={tokensQuery.data?.tokens}
      />
    ),
    data: (
      <DataPanel
        creditUrl={creditUrl}
        deleteEmail={deleteEmail}
        deleteError={deleteError}
        deleteOpen={deleteOpen}
        deletePending={deleteAccount.isPending}
        email={email}
        onDelete={() => deleteAccount.mutate()}
        onDeleteEmailChange={(value) => {
          setDeleteEmail(value);
          setDeleteError(null);
        }}
        onToggleDelete={() => setDeleteOpen((open) => !open)}
      />
    ),
  };

  const sectionSheet = embeddedSectionSheet(section);
  return (
    <AccountShell active={accountSectionPath(section)} hidePlans={hidePlans}>
      <div className={styles.page}>
        {section === 'connections' ? null : (
          <h1 className={styles.pageTitle} id="settings-title">
            {settingsTitle(section)}
          </h1>
        )}

        {sectionSheet ? (
          sectionSheet === 'tokens' ? (
            <div className={styles.panelStack} data-account-section={section}>
              {sheetBodies[sectionSheet]}
            </div>
          ) : (
            <div className={styles.card} data-account-section={section}>
              {sheetBodies[sectionSheet]}
            </div>
          )
        ) : (
          <>
            <SettingsHome
              creditPence={creditPence}
              creditUrl={creditUrl}
              currentPlan={currentPlan}
              embedded={embedded}
              loginNextUrl={loginNextUrl}
              onOpenSheet={setSheet}
              profile={profilePanel}
              rows={rows}
            />
            {sheet ? (
              <Sheet title={sheetTitle(creditUrl)} onClose={() => setSheet(null)}>
                {sheetBodies[sheet]}
              </Sheet>
            ) : null}
          </>
        )}
      </div>
    </AccountShell>
  );
}
