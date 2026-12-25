// @jsxImportSource react
import { AccountShell } from './account-shell';
import type { AccountBillingCard, AccountBillingInit } from './init';

import styles from './account-billing-page.module.css';

const VARIANT_CLASS: Record<NonNullable<AccountBillingCard['variant']>, string> = {
  osmium: styles.osmiumPlan,
  vanadium: styles.vanadiumPlan,
  core: styles.corePlan,
  rhodium: styles.rhodiumPlan,
  iridium: styles.iridiumPlan,
};

const SEAL_CLASS: Record<NonNullable<AccountBillingCard['variant']>, string> = {
  osmium: styles.osmiumSeal,
  vanadium: styles.vanadiumSeal,
  core: styles.coreSeal,
  rhodium: styles.rhodiumSeal,
  iridium: styles.iridiumSeal,
};

function PlanAction({
  action,
  quiet = false,
}: {
  action: AccountBillingCard['action'];
  quiet?: boolean;
}) {
  if (action.kind === 'note') {
    return <p className={styles.meta}>{action.text}</p>;
  }
  if (action.kind === 'cancel') {
    return (
      <form action="/billing/cancel" className={styles.inline} method="post">
        <button className={quiet ? styles.quietButton : undefined} type="submit">
          {action.label}
        </button>
      </form>
    );
  }
  const endpoint = action.kind === 'checkout' ? '/billing/checkout' : '/billing/change';
  return (
    <form action={endpoint} className={styles.inline} method="post">
      <input name="tier" type="hidden" value={action.tier} />
      <button
        className={action.kind === 'change' && action.secondary ? styles.secondary : undefined}
        type="submit"
      >
        {action.label}
      </button>
    </form>
  );
}

export function PlanCard({
  card,
  standalone = false,
  planLink,
}: {
  card: AccountBillingCard;
  standalone?: boolean;
  planLink?: { href: string; label: string };
}) {
  const className = [
    styles.card,
    card.current ? styles.currentPlan : '',
    card.variant ? VARIANT_CLASS[card.variant] : '',
    standalone ? styles.standaloneCard : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section aria-label={`${card.name} plan`} className={className}>
      {card.tag ? <span className={styles.tag}>{card.tag}</span> : null}
      {card.seal ? (
        <span
          aria-hidden="true"
          className={`${styles.metalSeal} ${SEAL_CLASS[card.variant ?? 'osmium']}`}
        >
          <small>{card.seal.number}</small>
          <strong>{card.seal.symbol}</strong>
        </span>
      ) : null}
      <h2>{card.name}</h2>
      <p className={styles.price}>
        {card.price}
        {card.period ? <span className={styles.pricePeriod}>{card.period}</span> : null}
      </p>
      <p className={styles.meta}>{card.meta}</p>
      <div className={styles.planActions}>
        {card.action.kind === 'cancel' ? (
          <>
            {planLink ? (
              <a className={styles.primaryLink} href={planLink.href}>
                {planLink.label}
              </a>
            ) : null}
            <PlanAction action={card.action} quiet={Boolean(planLink)} />
          </>
        ) : (
          <>
            <PlanAction action={card.action} />
            {planLink ? (
              <a className={styles.primaryLink} href={planLink.href}>
                {planLink.label}
              </a>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

export function AccountBillingPage({ title, cards, note }: AccountBillingInit) {
  return (
    <AccountShell active="/account/upgrade">
      <div className={styles.page}>
        <h1 className={styles.pageTitle} id="billing-title">
          {title}
        </h1>
        {cards.length > 0 ? (
          <div className={styles.grid}>
            {cards.map((card) => (
              <PlanCard card={card} key={card.key} />
            ))}
          </div>
        ) : null}
        <p className={styles.note}>{note}</p>
      </div>
    </AccountShell>
  );
}
