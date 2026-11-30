import { db, sql } from '@hominem/db/core';
import type { DbHandle } from '@hominem/db/core';

/**
 * Refills a transaction's minor-unit amounts and review flag from the columns they come from. Call
 * it after any write to a transaction's amount, currency, settled amount, account or source, in the
 * same database transaction. The rules match the backfill in the migration that added the columns:
 * nothing is converted, and a row that can't be filled is flagged for review.
 */
export async function refreshTransactionMoney(ids: string[], within: DbHandle = db): Promise<void> {
  if (ids.length === 0) return;
  await sql`
    with scaled as (
      select
        t.id,
        t.amount * power(10::numeric, oc.minor_unit_scale) as original_scaled,
        oc.code as original_code,
        t.settled_amount * power(10::numeric, ac.minor_unit_scale) as settled_scaled,
        t.settled_amount,
        t.settled_currency_code,
        t.amount,
        t.currency_code,
        t.source,
        a.currency_code as account_code,
        ac.code as account_catalogued
      from app.finance_transactions as t
      join app.finance_accounts as a on a.id = t.account_id
      left join app.currency_catalogue as oc on oc.code = t.currency_code
      left join app.currency_catalogue as ac on ac.code = a.currency_code
      where t.id = any(${ids}::uuid[])
    ),
    original as (
      select
        *,
        case when original_scaled = trunc(original_scaled) then original_scaled::bigint end
          as original_minor
      from scaled
    ),
    money as (
      select
        *,
        case
          when settled_amount is null then
            case when original_minor is not null and original_code = account_code
              then original_minor end
          when settled_currency_code = account_code
            and account_catalogued is not null
            and settled_scaled = trunc(settled_scaled)
            and (currency_code <> account_code or settled_amount = abs(amount))
            and (amount <> 0 or settled_amount = 0)
            then (sign(amount) * settled_scaled)::bigint
        end as account_minor
      from original
    )
    update app.finance_transactions as t
    set
      original_amount_minor = m.original_minor,
      original_currency = case when m.original_minor is not null then m.original_code end,
      account_amount_minor = m.account_minor,
      account_currency = case when m.account_minor is not null then m.account_code end,
      needs_review =
        m.original_minor is null or m.account_minor is null or coalesce(m.source = 'manual', false),
      review_reason = case
        when m.original_code is null then 'unknown_currency'
        when m.original_minor is null then 'too_many_decimals'
        when m.account_minor is null and m.settled_amount is not null then 'settled_amount_mismatch'
        when m.account_minor is null then 'differs_from_account_currency'
        when m.source = 'manual' then 'unvalidated_source'
      end
    from money as m
    where t.id = m.id
  `.execute(within);
}
