/**
 * Screenshots for docs/JOURNAL.md (mock data only). Skipped in normal runs;
 * refresh them with:  SCREENSHOTS=1 pnpm test:e2e journal
 */
import { expect, test } from '@playwright/test';

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to refresh the journal screenshots');

test('journal screenshots', async ({ page }) => {
  await page.goto('/');
  await page.locator('.pace select').first().selectOption('0.25');
  await page.locator('[data-scenario="parallel"]').first().click();
  await expect(page.locator('li.row[data-state="waiting"]')).toHaveCount(2, { timeout: 60_000 });
  await page.screenshot({ path: 'docs/journal/phase1-main-waiting.png' });

  await page.locator('li.row', { hasText: 'Refactorer' }).locator('.row-main').click();
  await expect(page.getByRole('complementary', { name: 'Activity of Refactorer' })).toBeVisible();
  await page.waitForTimeout(400); // let the drawer finish sliding in
  await page.screenshot({ path: 'docs/journal/phase1-drawer.png' });

  for (const v of ['a', 'b', 'c', 'hybrid']) {
    await page.goto(`/lab/${v}`);
    await expect(page.getByText('My recommendation:')).toBeVisible();
    await page.waitForTimeout(600); // treemap and river measure their size first
    await page.screenshot({ path: `docs/journal/lab-${v}.png` });
  }
});
