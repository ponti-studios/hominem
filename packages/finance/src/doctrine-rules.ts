/**
 * Set-based doctrine jobs: learn rules from history and apply them to rows nobody has
 * categorized. Each is one server operation however long the history is, so no caller
 * ever has to page through transactions to do either.
 */
import crypto from 'node:crypto';

import { db } from '@hominem/db/core';
import { sql, type SqlBool } from 'kysely';

import { FINANCE_TRANSACTION_ENTITY_TYPE } from './contracts';
import type { MerchantRule, SyncDoctrine, TagRule } from './finance.doctrine.schema';
import { categorize, classifyRow, normalizeMerchant, tagsFor } from './ingest';
import { ensureTagIds, UNCATEGORIZED_NAME } from './sheet-import';
import { sqlValueList, toCents, toNumber } from './utils';

/** Row classes have their own doctrine lists, so a name alone never proposes them. */
const ROW_CLASS_CATEGORIES = new Set(['transfers', 'income']);
const WRITE_CHUNK = 5000;

export type SuggestOptions = { from?: string; minRows: number; minAgreement: number };

type CategoryCount = { name: string; count: number };

type MerchantHistory = {
  categories: Map<string, number>;
  tags: Map<string, Map<string, number>>;
  /** Uncategorized rows, kept per amount and account because row-class rules read both. */
  open: Array<{ merchant: string; amountCents: number; accountName: string; count: number }>;
};

const ranked = (counts: Map<string, number>): CategoryCount[] =>
  [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

const isUncategorized = (name: string | null) =>
  name === null || name.trim().toLowerCase() === UNCATEGORIZED_NAME.toLowerCase();

const matchCategory = (
  merchant: string,
  amountCents: number,
  accountName: string,
  doctrine: SyncDoctrine,
) =>
  classifyRow(merchant, amountCents, accountName, doctrine) ||
  categorize(merchant, amountCents, doctrine);

function ledgerRows(userId: string, from?: string, to?: string) {
  let query = db
    .selectFrom('app.financeTransactions as t')
    .innerJoin('app.financeAccounts as a', 'a.id', 't.accountId')
    .leftJoin('app.financeCategories as c', 'c.id', 't.categoryId')
    .where('t.userId', '=', userId)
    .where('t.excluded', '=', false)
    .where(sql<SqlBool>`t.transaction_type is distinct from 'adjustment'`);
  if (from) query = query.where('t.postedOn', '>=', from);
  if (to) query = query.where('t.postedOn', '<=', to);
  return query;
}

const merchantColumn = sql<string>`coalesce(t.merchant_name, t.description, '')`;

async function merchantHistory(userId: string, from?: string) {
  const [counts, tagCounts] = await Promise.all([
    ledgerRows(userId, from)
      .select([
        merchantColumn.as('merchant'),
        'c.name as category',
        'a.name as accountName',
        // Only uncategorized rows need their amount; everything else groups by name.
        sql<
          string | null
        >`case when c.name is null or lower(btrim(c.name)) = 'uncategorized' then t.amount end`.as(
          'openAmount',
        ),
        sql<string>`count(*)`.as('count'),
      ])
      .groupBy([sql`1`, sql`2`, sql`3`, sql`4`])
      .execute(),
    ledgerRows(userId, from)
      .innerJoin('app.tagAssignments as ta', (join) =>
        join
          .onRef('ta.entityId', '=', 't.id')
          .on(
            sql<SqlBool>`ta.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass and ta.removed_at is null`,
          ),
      )
      .innerJoin('app.tags as tg', 'tg.id', 'ta.tagId')
      .select([
        merchantColumn.as('merchant'),
        'c.name as category',
        'tg.name as tag',
        sql<string>`count(*)`.as('count'),
      ])
      .groupBy([sql`1`, sql`2`, sql`3`])
      .execute(),
  ]);

  const merchants = new Map<string, MerchantHistory>();
  const entry = (key: string) => {
    let found = merchants.get(key);
    if (!found) {
      found = { categories: new Map(), tags: new Map(), open: [] };
      merchants.set(key, found);
    }
    return found;
  };
  for (const row of counts) {
    const key = normalizeMerchant(row.merchant);
    if (!key || key.length > 300) continue;
    const count = Number(row.count);
    if (isUncategorized(row.category)) {
      entry(key).open.push({
        merchant: row.merchant,
        amountCents: toCents(toNumber(row.openAmount)),
        accountName: row.accountName,
        count,
      });
    } else {
      const categories = entry(key).categories;
      categories.set(row.category!, (categories.get(row.category!) ?? 0) + count);
    }
  }
  for (const row of tagCounts) {
    const key = normalizeMerchant(row.merchant);
    if (!key || isUncategorized(row.category)) continue;
    const byCategory = entry(key).tags;
    const tags = byCategory.get(row.category!) ?? new Map<string, number>();
    tags.set(row.tag, (tags.get(row.tag) ?? 0) + Number(row.count));
    byCategory.set(row.category!, tags);
  }
  return merchants;
}

/**
 * Exact-match rules for merchants whose history agrees with itself and that the doctrine
 * doesn't already cover. Merchants that disagree come back as `mixed` for a person to rule on.
 */
export async function suggestDoctrineRules(
  userId: string,
  doctrine: SyncDoctrine,
  { from, minRows, minAgreement }: SuggestOptions,
) {
  const merchants = await merchantHistory(userId, from);
  const note = 'Learned from transaction history.';
  const merchantRules: Array<MerchantRule & { matchMode: 'exact'; rows: number }> = [];
  const tagRules: Array<TagRule & { matchMode: 'exact'; rows: number }> = [];
  const mixed: Array<{ merchant: string; uncategorized: number; categories: CategoryCount[] }> = [];
  const unmatched: Array<{ merchant: string; uncategorized: number }> = [];

  for (const [key, history] of merchants) {
    const categories = ranked(history.categories);
    const known = categories.reduce((sum, category) => sum + category.count, 0);
    const uncategorized = history.open.reduce((sum, row) => sum + row.count, 0);
    const covered = categorize(key, null, doctrine);
    const top = categories[0];
    const agrees = known >= minRows && top !== undefined && top.count / known >= minAgreement;

    if (!covered && agrees && !ROW_CLASS_CATEGORIES.has(top.name.toLowerCase())) {
      merchantRules.push({
        matchMode: 'exact',
        pattern: key,
        category: top.name,
        note,
        rows: known,
      });
    } else if (!covered && uncategorized > 0) {
      if (known >= minRows && !agrees) {
        mixed.push({ merchant: key, uncategorized, categories: categories.slice(0, 5) });
      } else if (
        history.open.some(
          (row) => !matchCategory(row.merchant, row.amountCents, row.accountName, doctrine),
        )
      ) {
        unmatched.push({ merchant: key, uncategorized });
      }
    }

    const category = covered || (agrees ? top.name : '');
    if (!category || tagsFor(key, category, doctrine).length > 0) continue;
    const inCategory = history.categories.get(category) ?? 0;
    if (inCategory < minRows) continue;
    const tags = ranked(history.tags.get(category) ?? new Map())
      .filter((tag) => tag.count / inCategory >= minAgreement)
      .map((tag) => tag.name);
    if (tags.length > 0) {
      tagRules.push({ matchMode: 'exact', pattern: key, tags, note, rows: inCategory });
    }
  }

  const byRows = (a: { rows: number; pattern: string }, b: { rows: number; pattern: string }) =>
    b.rows - a.rows || a.pattern.localeCompare(b.pattern);
  const byOpen = (
    a: { uncategorized: number; merchant: string },
    b: { uncategorized: number; merchant: string },
  ) => b.uncategorized - a.uncategorized || a.merchant.localeCompare(b.merchant);
  merchantRules.sort(byRows);
  tagRules.sort(byRows);
  mixed.sort(byOpen);
  unmatched.sort(byOpen);

  const proposed: SyncDoctrine = {
    ...doctrine,
    merchantRules: [...doctrine.merchantRules, ...merchantRules],
  };
  const coverage = { uncategorized: 0, coveredNow: 0, coveredWithSuggestions: 0 };
  for (const history of merchants.values()) {
    for (const row of history.open) {
      coverage.uncategorized += row.count;
      if (matchCategory(row.merchant, row.amountCents, row.accountName, doctrine)) {
        coverage.coveredNow += row.count;
      }
      if (matchCategory(row.merchant, row.amountCents, row.accountName, proposed)) {
        coverage.coveredWithSuggestions += row.count;
      }
    }
  }
  return {
    merchantRules: merchantRules.map(({ matchMode, pattern, category, note }) => ({
      matchMode,
      pattern,
      category,
      note,
    })),
    tagRules: tagRules.map(({ matchMode, pattern, tags, note }) => ({
      matchMode,
      pattern,
      tags,
      note,
    })),
    mixed,
    unmatched,
    coverage,
  };
}

export type RecategorizeOptions = {
  from?: string;
  to?: string;
  dryRun: boolean;
  sampleLimit: number;
};

const openForRules = sql<SqlBool>`t.category_set_by is distinct from 'person'
  and (c.id is null or lower(btrim(c.name)) = 'uncategorized')`;

/**
 * Applies the doctrine to uncategorized rows. A value a person set is never replaced, and a
 * rule naming a category that doesn't exist is reported instead of creating one.
 */
export async function recategorizeTransactions(
  userId: string,
  doctrine: SyncDoctrine,
  { from, to, dryRun, sampleLimit }: RecategorizeOptions,
) {
  const [rows, categories] = await Promise.all([
    ledgerRows(userId, from, to)
      .where(openForRules)
      .select([
        't.id',
        't.postedOn',
        't.amount',
        't.currencyCode',
        't.tagsSetBy',
        'a.name as accountName',
        merchantColumn.as('merchant'),
      ])
      .orderBy('t.postedOn', 'desc')
      .orderBy('t.id')
      .execute(),
    db
      .selectFrom('app.financeCategories')
      .select(['id', 'name'])
      .where('userId', '=', userId)
      .orderBy('createdAt', 'desc')
      .execute(),
  ]);
  // Oldest wins when old duplicates share a name, so it goes into the map last.
  const categoryByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));
  const unknown = new Map<string, number>();
  const matches = rows.flatMap((row) => {
    const amountCents = toCents(toNumber(row.amount));
    const name = matchCategory(row.merchant, amountCents, row.accountName, doctrine);
    if (!name || isUncategorized(name)) return [];
    const category = categoryByName.get(name.trim().toLowerCase());
    if (!category) {
      unknown.set(name, (unknown.get(name) ?? 0) + 1);
      return [];
    }
    return [{ ...row, amountCents, category }];
  });

  let applied = matches;
  let tagged = 0;
  if (!dryRun && matches.length > 0) {
    await db.transaction().execute(async (trx) => {
      const updated = new Set<string>();
      const byCategory = Map.groupBy(matches, (match) => match.category.id);
      for (const [categoryId, group] of byCategory) {
        for (let start = 0; start < group.length; start += WRITE_CHUNK) {
          const ids = group.slice(start, start + WRITE_CHUNK).map((match) => match.id);
          // Re-checked at write time, so a hand edit saved while we were matching still wins.
          const written = await trx
            .updateTable('app.financeTransactions')
            .set({ categoryId, categorySetBy: 'rule' })
            .where('userId', '=', userId)
            .where('id', 'in', ids)
            .where(
              sql<SqlBool>`category_set_by is distinct from 'person' and (category_id is null or category_id in (
                select id from app.finance_categories where user_id = ${userId} and lower(btrim(name)) = 'uncategorized'))`,
            )
            .returning('id')
            .execute();
          for (const row of written) updated.add(row.id);
        }
      }
      applied = matches.filter((match) => updated.has(match.id));

      const wanted = applied.flatMap((match) => {
        if (match.tagsSetBy === 'person') return [];
        const names = tagsFor(match.merchant, match.category.name, doctrine);
        return names.length > 0 ? [{ id: match.id, names }] : [];
      });
      if (wanted.length === 0) return;
      const already = await trx
        .selectFrom('app.tagAssignments')
        .select('entityId')
        .where(sql<SqlBool>`entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`)
        .where(sql<SqlBool>`entity_id in (${sqlValueList(wanted.map((row) => row.id))})`)
        .execute();
      const hasTags = new Set(already.map((row) => row.entityId));
      const untagged = wanted.filter((row) => !hasTags.has(row.id));
      if (untagged.length === 0) return;
      const names = [...new Set(untagged.flatMap((row) => row.names))];
      const tagIds = new Map<string, string>();
      for (const name of names) {
        const [id] = await ensureTagIds(userId, [name], trx);
        if (id) tagIds.set(name, id);
      }
      const assignments = untagged.flatMap((row) =>
        [...new Set(row.names.map((name) => tagIds.get(name)!))].map((tagId) => ({
          id: crypto.randomUUID(),
          tagId,
          entityTable: FINANCE_TRANSACTION_ENTITY_TYPE,
          entityId: row.id,
        })),
      );
      for (let start = 0; start < assignments.length; start += WRITE_CHUNK) {
        await trx
          .insertInto('app.tagAssignments')
          .values(assignments.slice(start, start + WRITE_CHUNK))
          .execute();
      }
      await trx
        .updateTable('app.financeTransactions')
        .set({ tagsSetBy: 'rule' })
        .where('userId', '=', userId)
        .where(
          'id',
          'in',
          untagged.map((row) => row.id),
        )
        .execute();
      tagged = untagged.length;
    });
  }

  const byCategory = new Map<string, number>();
  for (const match of applied) {
    byCategory.set(match.category.name, (byCategory.get(match.category.name) ?? 0) + 1);
  }
  return {
    scanned: rows.length,
    matched: matches.length,
    updated: dryRun ? 0 : applied.length,
    tagged,
    byCategory: ranked(byCategory),
    unknownCategories: ranked(unknown),
    sample: applied.slice(0, sampleLimit).map((match) => ({
      id: match.id,
      postedOn: String(match.postedOn),
      merchant: match.merchant,
      amountCents: match.amountCents,
      currencyCode: match.currencyCode,
      category: match.category.name,
    })),
  };
}
