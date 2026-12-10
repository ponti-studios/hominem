import { expect, test } from '@playwright/test';

/**
 * Shell regression: platform chrome. The dock, command palette
 * grouping/filter, the finance section, and phone width. Screenshots
 * land in test-results/.
 */
test('platform shell navigation', async ({ page }) => {
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shell-tasks.png' });

  // Task views live in the section nav
  const taskViews = page.getByRole('navigation', { name: 'Tasks' });
  await taskViews.getByRole('link', { name: 'Completed' }).click();
  await expect(page.getByRole('heading', { name: 'Completed', level: 1 })).toBeVisible();
  await taskViews.getByRole('link', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();

  // Command palette
  await page.keyboard.press('Meta+K');
  await expect(page.getByRole('dialog', { name: 'Search and commands' })).toBeVisible();
  await page.screenshot({ path: 'test-results/shell-palette.png' });
  await page.keyboard.type('runway');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shell-palette-runway.png' });
  await page.keyboard.press('Escape');

  // Finance section
  await page.goto('/finance');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Open apps' }).click();
  await expect(page.getByRole('menuitem', { name: /^Finance/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/shell-finance.png' });

  // Mobile
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  await page.screenshot({ path: 'test-results/shell-mobile.png' });
});
