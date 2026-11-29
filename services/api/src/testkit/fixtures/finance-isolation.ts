/**
 * Two made-up finance users for the isolation suites. The owner gets one of everything and every
 * secret value is easy to spot, so a stranger's response either carries one or it doesn't.
 */
import { db, sql } from '@hominem/db/core';
import {
  createFinanceRule,
  linkTransferPair,
  saveRunwayCurrency,
  FINANCE_TRANSACTION_ENTITY_TYPE,
} from '@hominem/finance-services';
import {
  removeUsers,
  resetUsers,
  seedAccount,
  seedBill,
  seedBudget,
  seedCategory,
  seedMonthlyBudgets,
  seedTagOn,
  seedTransaction,
} from '@hominem/finance-services/test/factory';

import {
  importReferenceRulebook,
  prepareRulings,
  queueRulingVerdict,
} from '../../application/finance.rulings.service';
import { callTool } from '../../mcp/tool-registry';
import '../../mcp/tools/finance';

/** Every secret string the owner holds starts with this. */
const SECRET = 'zzsecret';
/** The owner's amounts all contain these digits, as cents or as a decimal. */
const SECRET_AMOUNT = /7373\.?73/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

export async function seedLedgers(ownerId: string, strangerId: string) {
  await resetUsers(ownerId, strangerId);

  await callTool(ownerId, 'finance_primary_currency_set', { currencyCode: 'GBP' });
  const account = await seedAccount({
    userId: ownerId,
    name: `${SECRET}-account`,
    currencyCode: 'GBP',
    provider: 'starling',
    providerAccountId: `${SECRET}-provider-account`,
    mask: '0000',
  });
  const savings = await seedAccount({
    userId: ownerId,
    name: `${SECRET}-savings`,
    currencyCode: 'GBP',
  });
  await saveRunwayCurrency(ownerId, 'GBP');
  const category = await seedCategory({ userId: ownerId, name: `${SECRET}-category` });
  const spareCategory = await seedCategory({ userId: ownerId, name: `${SECRET}-spare` });
  const filed = await seedTransaction({
    userId: ownerId,
    accountId: account.id,
    categoryId: category.id,
    amount: -7373.73,
    currencyCode: 'GBP',
    postedOn: '2026-11-02',
    description: `${SECRET}-filed`,
    merchantName: `${SECRET}-merchant-name`,
    source: 'starling',
    externalId: `${SECRET}-external-filed`,
  });
  const unfiled = await seedTransaction({
    userId: ownerId,
    accountId: account.id,
    amount: -73.7373,
    currencyCode: 'GBP',
    postedOn: '2026-11-03',
    description: `${SECRET}-unfiled`,
    source: 'starling',
    externalId: `${SECRET}-external-unfiled`,
  });
  const transfers = await seedCategory({ userId: ownerId, name: 'Transfers' });
  const leg = (accountId: string, amount: number, name: string) =>
    seedTransaction({
      categoryId: transfers.id,
      userId: ownerId,
      accountId,
      amount,
      currencyCode: 'GBP',
      postedOn: '2026-11-04',
      description: `${SECRET}-${name}`,
    });
  const transferOut = await leg(account.id, -7373.73, 'transfer-out');
  const transferIn = await leg(savings.id, 7373.73, 'transfer-in');
  if (!(await linkTransferPair(ownerId, transferOut.id, transferIn.id))) {
    throw new Error('The owner transfer pair did not link.');
  }
  // A matching pair nobody has linked yet, so the transfer finder has something to suggest.
  for (const [accountId, amount] of [
    [account.id, -17373.73],
    [savings.id, 17373.73],
  ] as const) {
    await seedTransaction({
      userId: ownerId,
      accountId,
      amount,
      currencyCode: 'GBP',
      postedOn: '2026-11-06',
      description: `${SECRET}-unlinked-transfer`,
      transactionType: 'transfer',
    });
  }
  const tag = await seedTagOn({ ownerUserid: ownerId, name: `${SECRET}-tag` }, [filed.id]);
  const bill = await seedBill({
    userId: ownerId,
    accountId: account.id,
    name: `${SECRET}-bill`,
    kind: 'water',
    accountNumber: `${SECRET}-bill-number`,
    paymentMethod: 'direct_debit',
    amountModel: 'top_up',
    expectedAmountCents: 737373,
    currencyCode: 'GBP',
    cadence: 'monthly',
    dueDay: 5,
  });
  const budget = await seedBudget({
    userId: ownerId,
    categoryId: category.id,
    amountCents: 737373,
    cadence: 'monthly',
  });
  await seedMonthlyBudgets([
    { userId: ownerId, categoryId: category.id, currencyCode: 'GBP', monthlyAmount: 7373.73 },
  ]);
  await callTool(ownerId, 'finance_bill_log_balance', {
    billId: bill.id,
    checkedAt: '2026-11-05T09:00:00Z',
    balanceCents: 737373,
    supplyStatus: 'connected',
    source: 'user_report',
    note: `${SECRET}-balance-note`,
  });
  const rule = await createFinanceRule(ownerId, {
    name: `${SECRET}-rule`,
    category: category.id,
    matchPattern: `${SECRET}-pattern`,
  });
  if (!rule.rule) throw new Error('The owner rule did not save.');
  await callTool(ownerId, 'finance_doctrine_import', {
    doctrine: {
      version: 1,
      merchantRules: [
        { matchMode: 'contains', pattern: `${SECRET}-merchant`, category: `${SECRET}-category` },
      ],
      tagRules: [],
      amountRules: [],
      transferMerchants: [],
      incomePatterns: [],
      coffeePatterns: [],
      lenses: [],
    },
  });
  await importReferenceRulebook(ownerId, {
    fingerprint: `${SECRET}-fingerprint`,
    rulebook: {
      categories: [`${SECRET}-category`],
      tags: [`${SECRET}-tag`],
      merchantRules: [],
      categoryRules: [],
      tagRules: [],
      coffeePatterns: [],
    },
  });
  const preparation = await prepareRulings(ownerId);
  const cluster = preparation.clusters.find((item) =>
    item.rows.some((row) => row.id === unfiled.id),
  );
  if (!cluster) throw new Error('The owner uncategorized row did not cluster.');
  const verdict = await queueRulingVerdict(ownerId, {
    preparationId: preparation.preparationId,
    clusterId: cluster.id,
    rowIds: [unfiled.id],
    verdict: 'change',
    category: `${SECRET}-category`,
    tags: [`${SECRET}-tag`],
  });
  const owner = {
    id: ownerId,
    accountId: account.id,
    accountName: account.name,
    savingsId: savings.id,
    categoryId: category.id,
    categoryName: category.name,
    spareCategoryId: spareCategory.id,
    filedId: filed.id,
    unfiledId: unfiled.id,
    transferOutId: transferOut.id,
    transferInId: transferIn.id,
    tagId: tag.id,
    tagName: tag.name,
    billId: bill.id,
    budgetId: budget.id,
    ruleId: rule.rule.id,
    ruleName: rule.rule.name,
    preparationId: preparation.preparationId,
    clusterId: cluster.id,
    verdictId: verdict.id,
    providerAccountId: `${SECRET}-provider-account`,
  };

  const own = await seedAccount({
    userId: strangerId,
    name: 'Stranger Account',
    currencyCode: 'GBP',
  });
  const ownCategory = await seedCategory({ userId: strangerId, name: 'Stranger Category' });
  const ownTransaction = await seedTransaction({
    userId: strangerId,
    accountId: own.id,
    categoryId: ownCategory.id,
    amount: -1.5,
    currencyCode: 'GBP',
    postedOn: '2026-11-02',
    description: 'Stranger Purchase',
  });
  const ownTag = await seedTagOn({ ownerUserid: strangerId, name: 'Stranger Tag' }, [
    ownTransaction.id,
  ]);
  const ownBill = await seedBill({
    userId: strangerId,
    name: 'Stranger Bill',
    kind: 'water',
    paymentMethod: 'manual',
    amountModel: 'fixed',
    currencyCode: 'GBP',
  });
  const ownBudget = await seedBudget({
    userId: strangerId,
    categoryId: ownCategory.id,
    amountCents: 100,
    cadence: 'monthly',
  });
  const ownRule = await createFinanceRule(strangerId, {
    name: 'Stranger Rule',
    category: ownCategory.id,
    matchPattern: 'stranger',
  });
  if (!ownRule.rule) throw new Error('The stranger rule did not save.');

  const stranger = {
    id: strangerId,
    accountId: own.id,
    categoryId: ownCategory.id,
    categoryName: ownCategory.name,
    transactionId: ownTransaction.id,
    tagId: ownTag.id,
    tagName: ownTag.name,
    billId: ownBill.id,
    budgetId: ownBudget.id,
    ruleId: ownRule.rule.id,
  };

  return { owner, stranger, cleanup: () => removeUsers(ownerId, strangerId) };
}

export type Ledgers = Awaited<ReturnType<typeof seedLedgers>>;

/** Everything one user owns in finance, plus any tag link touching their rows. */
export async function snapshot(userId: string) {
  const tables = [
    'app.financeAccounts',
    'app.financeBillBalanceEntries',
    'app.financeBills',
    'app.financeBudgets',
    'app.financeCategories',
    'app.financeMonthlyBudgets',
    'app.financeRules',
    'app.financeRulingEvents',
    'app.financeRulingPreparations',
    'app.financeRulingRulebooks',
    'app.financeRulingVerdicts',
    'app.financeSyncDoctrine',
    'app.financeTransactions',
  ] as const;
  const owned: Record<string, unknown[]> = {};
  for (const table of tables) {
    owned[table] = await db
      .selectFrom(table)
      .selectAll()
      .where('userId', '=', userId)
      .orderBy('id')
      .execute();
  }
  owned.rowsInOwnAccounts = await db
    .selectFrom('app.financeTransactions')
    .selectAll()
    .where((eb) =>
      eb(
        'accountId',
        'in',
        eb.selectFrom('app.financeAccounts').select('id').where('userId', '=', userId),
      ),
    )
    .orderBy('id')
    .execute();
  owned.runway = await db
    .selectFrom('app.financeRunwayPreferences')
    .selectAll()
    .where('userId', '=', userId)
    .execute();
  owned.profile = await db
    .selectFrom('app.userProfiles')
    .selectAll()
    .where('userId', '=', userId)
    .execute();
  owned.tags = await db
    .selectFrom('app.tags')
    .selectAll()
    .where('ownerUserid', '=', userId)
    .orderBy('id')
    .execute();
  owned.tagAssignments = await db
    .selectFrom('app.tagAssignments')
    .selectAll()
    .where((eb) =>
      eb.or([
        eb('tagId', 'in', eb.selectFrom('app.tags').select('id').where('ownerUserid', '=', userId)),
        eb.and([
          eb('entityTable', '=', sql<string>`${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`),
          eb(
            'entityId',
            'in',
            eb.selectFrom('app.financeTransactions').select('id').where('userId', '=', userId),
          ),
        ]),
      ]),
    )
    .orderBy('tagId')
    .orderBy('entityId')
    .execute();
  return owned;
}

/**
 * Owner data found in `response` that the caller didn't already put in `request`. Echoing back what
 * you sent isn't a leak; learning anything else is.
 */
export function leaks(response: unknown, request: unknown, ownerIds: readonly string[]) {
  const sent = JSON.stringify(request ?? null);
  const received = JSON.stringify(response ?? null) ?? '';
  const found = [
    ...(received.match(new RegExp(`${SECRET}[a-z0-9-]*`, 'gi')) ?? []),
    ...ownerIds.filter((id) => received.includes(id)),
  ].filter((value) => !sent.includes(value));
  const amount = received.replace(UUID, '').match(SECRET_AMOUNT)?.[0];
  if (amount && !SECRET_AMOUNT.test(sent.replace(UUID, ''))) found.push(amount);
  return [...new Set(found)];
}

/** Owner ids that ended up saved on one of the stranger's rows. */
export async function borrowedIds(strangerId: string, owner: Ledgers['owner']) {
  const saved = JSON.stringify(await snapshot(strangerId));
  return ownerIds(owner).filter((id) => saved.includes(id));
}

export function ownerIds(owner: Ledgers['owner']) {
  return Object.values(owner).filter(
    (value): value is string =>
      typeof value === 'string' && new RegExp(`^${UUID.source}$`).test(value),
  );
}
