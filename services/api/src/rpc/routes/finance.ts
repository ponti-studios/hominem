import { Hono } from 'hono';

import type { AppContext } from '../middleware/auth';
import { accountsRoutes } from './finance.accounts';
import { affordabilityRoutes } from './finance.affordability';
import { analyzeRoutes } from './finance.analyze';
import { budgetRoutes } from './finance.budget';
import { categoriesRoutes } from './finance.categories';
import { ledgerRoutes } from './finance.ledger';
import { rulingsRoutes } from './finance.rulings';
import { runwayRoutes } from './finance.runway';
import { tagsRoutes } from './finance.tags';
import { transactionsRoutes } from './finance.transactions';

// Stitches together all the finance sub-routers (transactions, accounts,
// budget, etc.) under one router.

export const financeRoutes = new Hono<AppContext>()
  .route('/transactions', transactionsRoutes)
  .route('/accounts', accountsRoutes)
  .route('/analyze', analyzeRoutes)
  .route('/tags', tagsRoutes)
  .route('/budget', budgetRoutes)
  .route('/categories', categoriesRoutes)
  .route('/ledger', ledgerRoutes)
  .route('/runway', runwayRoutes)
  .route('/rulings', rulingsRoutes)
  .route('/affordability', affordabilityRoutes);

export type AppType = typeof financeRoutes;
