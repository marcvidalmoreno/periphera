/**
 * Screenshots for docs/JOURNAL.md (mock data only). Skipped in normal runs;
 * refresh them with:  SCREENSHOTS=1 pnpm test:e2e journal
 *
 * Phase 1's pictures (phase1-*.png, lab-*.png) were taken by this file at
 * the `phase-1` tag; the main screen has moved on since, so they are kept as
 * history and only Phase 2's are refreshed here.
 */
import { expect, test } from '@playwright/test';

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to refresh the journal screenshots');

test('phase 2 journal screenshots', async ({ page }) => {
  await page.goto('/');
  await page.locator('.pace select').first().selectOption('0.25');
  await page.locator('[data-scenario="single"]').first().click();
  const row = page.locator('li.row', { hasText: 'Validator' });
  await expect(row).toHaveAttribute('data-state', 'waiting', { timeout: 60_000 });
  await row.locator('.btn-accent').click();
  await expect(row).toHaveAttribute('data-state', 'done_unreviewed', { timeout: 60_000 });
  await page.waitForTimeout(600); // map and river measure their size first
  await page.screenshot({ path: 'docs/journal/phase2-main.png' });

  await page.locator('body').click({ position: { x: 5, y: 300 } });
  for (let i = 0; i < 6; i++) await page.keyboard.press('[');
  await page.getByRole('button', { name: 'Revert this step…' }).click();
  await expect(page.locator('.preview')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/journal/phase2-revert-preview.png' });

  await page.getByRole('button', { name: 'Revert all 3' }).click();
  await expect(page.locator('[data-notice]')).toContainText('Reverted step 3');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/journal/phase2-reverted.png' });

  await page.locator('.task').first().getByRole('button', { name: 'Land…' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/journal/phase2-land.png' });
});
