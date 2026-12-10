import { expect, test, type Page } from '@playwright/test';

/**
 * Persona: Maya Chen, freelance product designer.
 *
 * Monday, 8:05am. Coffee in hand, twelve minutes before her first client call.
 * She does a Monday money review: how the month is pacing, where the money
 * went, whether the checking account matches reality, and how low her cash
 * gets over the next few months.
 *
 * This spec exists to record that journey end to end. It is read-only: no
 * finance record is created, edited, or deleted. It needs a user with at least
 * one account, and skips otherwise.
 */

test.use({
  video: 'on',
  viewport: { width: 1280, height: 800 },
  launchOptions: { slowMo: 220 },
});

test.setTimeout(180_000);

async function go(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

test('Maya’s Monday money review', async ({ page }) => {
  test.info().annotations.push({
    type: 'persona',
    description: 'Maya Chen, freelance product designer, Monday 8:05am money review',
  });

  const accountLinks = page.getByRole('list', { name: / accounts$/ }).getByRole('link');

  // 08:05 — How is the month going?
  await test.step('Overview: this month and account balances', async () => {
    await go(page, '/finance');
    await expect(page.getByRole('heading', { name: 'Finance', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Monthly financial overview' })).toBeVisible();
    test.skip((await accountLinks.count()) === 0, 'This user has no accounts.');
    await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
    await page.waitForTimeout(900);
  });

  // 08:07 — Where did it go?
  await test.step('Analytics: spending and trends', async () => {
    await page.getByRole('link', { name: 'Analytics', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible();
    await page.waitForTimeout(900);
  });

  // 08:09 — Does her main account match what she thinks?
  await test.step('First account: open Fix balance, then back out', async () => {
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    await accountLinks.first().click();
    await expect(page).toHaveURL(/\/finance\/accounts\/[^/]+$/);
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Fix balance' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
  });

  // 08:11 — How low does the cash get?
  await test.step('Planner: the lowest point ahead', async () => {
    await go(page, '/finance/planner');
    await expect(page.getByRole('heading', { name: 'Planner', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assumptions' })).toBeVisible();
    await page.waitForTimeout(900);
  });

  // 08:13 — One more look at the trends.
  await test.step('Search: jump back to Analytics', async () => {
    await page.getByRole('button', { name: 'Search or ask' }).click();
    const search = page.getByRole('combobox', {
      name: 'Search transactions, accounts, pages, and actions',
    });
    await search.fill('analytics');
    await expect(page.getByRole('option', { name: /Analytics/ }).first()).toBeVisible();
    await page
      .getByRole('option', { name: /Analytics/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/finance\/analytics/);
    await page.waitForTimeout(900);
  });
});
