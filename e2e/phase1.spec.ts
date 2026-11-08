/**
 * Phase 1 acceptance (BRIEF §10): "I can start a mock run, watch states
 * change live, open the drawer, reload the page and see the same state
 * rebuilt from the log." Plus the /lab variants.
 */
import { expect, test, type Page } from '@playwright/test';

/** Start a scenario at fast pace through the UI, as a person would. */
async function start(page: Page, scenario: 'single' | 'parallel') {
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible();
  // Choose "Fast (4×)" if the pace control is on screen.
  const pace = page.locator('.pace select').first();
  await pace.selectOption('0.25');
  await page.locator(`[data-scenario="${scenario}"]`).first().click();
}

const row = (page: Page, name: string) => page.locator('li.row', { hasText: name });

test('a mock run changes state live, waits for me, and uses my answer', async ({ page }) => {
  await start(page, 'single');
  const validator = row(page, 'Validator');

  // States change live, without a reload.
  await expect(validator).toHaveAttribute('data-state', /planning|working/);
  await expect(validator).toHaveAttribute('data-state', 'waiting');

  // The question offers the recommended answer first; pick the OTHER one by key.
  await expect(validator.getByRole('button', { name: /Yes, accept it/ })).toHaveClass(/btn-accent/);
  await validator.locator('.row-main').focus();
  await page.keyboard.press('2');

  await expect(validator).toHaveAttribute('data-state', 'done_unreviewed');
  await expect(validator.locator('.now')).toHaveText('Email validation in 2 forms, 11 tests passing');
  await expect(page.locator('[data-tile="review"] dd')).toHaveText('1');

  // The drawer tells the story in chapters, including my answer.
  await validator.locator('.row-main').click();
  const drawer = page.getByRole('complementary', { name: 'Activity of Validator' });
  await expect(drawer.getByText('Explored src/components and 1 more: 4 files read, 0 changed')).toBeVisible();
  await expect(drawer.getByText('Tests: 10 passed, 1 failed')).toBeVisible();
  await expect(drawer.getByText(/You chose "No, reject it"/)).toBeVisible();

  // Esc closes it and focus goes back to the row that opened it.
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(validator.locator('.row-main')).toBeFocused();

  // Done (unreviewed) → Done.
  await validator.getByRole('button', { name: 'Mark as reviewed' }).click();
  await expect(validator).toHaveAttribute('data-state', 'done');
});

test('a reload rebuilds exactly the same state from the log', async ({ page }) => {
  await start(page, 'parallel');
  await expect(page.locator('li.row')).toHaveCount(2);
  // Wait until both agents are asking: a stable, interesting moment.
  await expect(page.locator('li.row[data-state="waiting"]')).toHaveCount(2, { timeout: 60_000 });

  const snapshot = () =>
    page.locator('li.row').evaluateAll((rows) =>
      rows.map((r) => [
        (r as HTMLElement).dataset.state,
        r.querySelector('.now')?.textContent?.trim(),
        r.querySelector('.meta')?.textContent?.replace(/\s+/g, ' ').trim(),
        r.querySelector('.q-text')?.textContent?.trim(),
      ]),
    );
  const glance = () => page.locator('.glance dd').allTextContents();

  const before = { rows: await snapshot(), glance: await glance() };
  await page.reload();
  await expect(page.locator('li.row')).toHaveCount(2);
  await expect.poll(async () => ({ rows: await snapshot(), glance: await glance() })).toEqual(before);

  // Answer both with the recommended option so the run can finish.
  for (const name of ['Validator', 'Refactorer']) {
    await row(page, name).locator('.btn-accent').click();
  }
  await expect(page.locator('li.row[data-state="done_unreviewed"]')).toHaveCount(2, { timeout: 60_000 });
});

test('states are announced politely to screen readers', async ({ page }) => {
  await page.goto('/');
  const live = page.locator('[aria-live="polite"]');
  await expect(live).toHaveCount(1);
});

test('each /lab variant renders from the same stream, with its note', async ({ page }) => {
  for (const [path, heading] of [
    ['/lab/a', 'A · Control Room'],
    ['/lab/b', 'B · Living Canvas'],
    ['/lab/c', 'C · The Score'],
    ['/lab/hybrid', 'Hybrid · Calm Control Room'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('link', { name: heading })).toHaveClass(/active/);
    await expect(page.getByText('My recommendation:')).toBeVisible();
  }
  // The map draws the demo repo, files and all.
  await page.goto('/lab/b');
  await expect(page.locator('[data-path="src/utils/date.ts"]')).toBeVisible();
});
