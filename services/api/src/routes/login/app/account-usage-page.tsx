// @jsxImportSource react
import { AccountShell } from './account-shell';

import styles from './account-usage-page.module.css';

const resetFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

function resetLabel(periodStart: string): string {
  const reset = new Date(periodStart);
  reset.setUTCMonth(reset.getUTCMonth() + 1);
  return `Resets ${resetFormatter.format(reset)} · UTC`;
}

export function AccountUsagePage({
  periodStart,
  aiUsedPercent,
  aiRemainingPercent,
  mcpUsed,
  mcpLimit,
  unlimitedPlan,
}: {
  periodStart: string;
  aiUsedPercent: number | null;
  aiRemainingPercent: number | null;
  mcpUsed: number;
  mcpLimit: number | null;
  unlimitedPlan: boolean;
}) {
  const unlimited = aiUsedPercent === null;
  return (
    <AccountShell active="/account/usage" hidePlans={unlimitedPlan}>
      <div className={styles.page}>
        <h1 className={styles.pageTitle} id="usage-title">
          Usage
        </h1>

        <section className={styles.hero} aria-label="AI allowance usage">
          <div className={styles.heroHead}>
            <div>
              <p className={styles.heroLabel}>AI allowance</p>
              <p className={styles.heroValue}>
                {unlimited ? 'Unlimited' : `${aiUsedPercent}% used`}
              </p>
            </div>
            <p className={styles.reset}>{resetLabel(periodStart)}</p>
          </div>
          {unlimited ? null : (
            <>
              <progress
                aria-label={`AI allowance used: ${aiUsedPercent}%`}
                className={styles.meter}
                max={100}
                value={aiUsedPercent}
              />
              <div className={styles.detailRow}>
                <p>Monthly allowance used</p>
                <p>{aiRemainingPercent}% remaining</p>
              </div>
            </>
          )}
          <p className={styles.explainer}>
            Longer conversations and AI-assisted replies use more of your monthly allowance.
          </p>
        </section>

        <section className={styles.card} aria-label="MCP tool calls usage">
          <div className={styles.row}>
            <p className={styles.rowLabel}>MCP tool calls</p>
            <div className={styles.reading}>
              <p className={styles.count}>{mcpUsed.toLocaleString('en-GB')}</p>
              <span className={styles.slash}>/</span>
              <p className={styles.limit}>
                {mcpLimit === null ? '∞' : mcpLimit.toLocaleString('en-GB')}
              </p>
            </div>
          </div>
          {mcpLimit === null ? null : (
            <div className={styles.meterWrap}>
              <progress
                aria-label="MCP tool calls usage"
                className={styles.meter}
                max={mcpLimit}
                value={Math.min(mcpUsed, mcpLimit)}
              />
            </div>
          )}
        </section>
      </div>
    </AccountShell>
  );
}
