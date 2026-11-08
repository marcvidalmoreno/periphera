/**
 * Phase 2 acceptance (BRIEF §10): "I revert step 3 of 5 and the app shows
 * which later steps depend on it before applying." In the bundled email
 * script, step 3 is "Compute the email message…" of 8 steps, and steps 4
 * and 5 use the name it adds. Plus scrubbing, `u` + Restore, and Land.
 */
import { expect, test, type Page } from '@playwright/test';

/** Run the one-agent script at fast pace, answer with the recommended option, wait until it's done. */
async function finishedRun(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible();
  await page.locator('.pace select').first().selectOption('0.25');
  await page.locator('[data-scenario="single"]').first().click();
  const row = page.locator('li.row', { hasText: 'Validator' });
  await expect(row).toHaveAttribute('data-state', 'waiting', { timeout: 60_000 });
  await row.locator('.btn-accent').click();
  await expect(row).toHaveAttribute('data-state', 'done_unreviewed', { timeout: 60_000 });
  const task = page.locator('.task').first();
  await expect(task).toContainText('8 steps');
  return { task, sessionId: await sessionOnScreen(page) };
}

async function sessionOnScreen(page: Page): Promise<string> {
  const state = (await (await page.request.get('/api/state')).json()) as { sessions: Record<string, { createdAt: string }> };
  return Object.entries(state.sessions).sort((a, b) => b[1].createdAt.localeCompare(a[1].createdAt))[0]![0];
}

async function eventTypes(page: Page, sessionId: string): Promise<string[]> {
  const events = (await (await page.request.get('/api/events')).json()) as { type: string; sessionId: string }[];
  return events.filter((e) => e.sessionId === sessionId).map((e) => e.type);
}

/** Press a key with focus on the page body (not in a field). */
async function press(page: Page, key: string, times = 1) {
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
}

test('reverting step 3 shows the later steps that depend on it, before anything is applied', async ({ page }) => {
  const { task, sessionId } = await finishedRun(page);

  // Scrub back with [: now → 8 → 7 → 6 → 5 → 4 → 3. The centre shows the past.
  await press(page, '[', 6);
  await expect(page.locator('.banner')).toContainText('Right after step 3 of 8');
  await expect(page.locator('.side h2')).toHaveText('Compute the email message next to the name message');
  await expect(page.getByRole('slider', { name: /Time river/ })).toHaveAttribute('aria-valuetext', /^Step 3 of 8/);

  await page.getByRole('button', { name: 'Revert this step…' }).click();
  const preview = page.locator('.preview');
  await expect(preview.getByRole('heading')).toHaveText('Reverting step 3 also affects 2 later steps');
  await expect(preview.locator('[data-dependent="4"]')).toContainText('uses emailMessage');
  await expect(preview.locator('[data-dependent="5"]')).toContainText('uses emailMessage');
  await expect(preview.locator('[data-dependent="4"] .conf')).toHaveText('inferred');
  // The river rings the same two steps, so you see when they happened.
  await expect(page.locator('.ring-dependent')).toHaveCount(2);
  // Nothing has happened yet: no revert in the log.
  expect(await eventTypes(page, sessionId)).not.toContain('revert.requested');

  await preview.getByRole('button', { name: 'Revert all 3' }).click();
  await expect(page.locator('[data-notice]')).toContainText('Reverted step 3 and 2 later steps.');
  await expect(page.locator('.banner')).toBeHidden(); // back to now, where the result is
  await expect(task).toContainText('5 steps');
  await expect(page.locator('.dot.taken')).toHaveCount(3);
  expect(await eventTypes(page, sessionId)).toEqual(expect.arrayContaining(['revert.requested', 'revert.applied']));

  // A revert is a checkpoint too: Restore brings the three steps back.
  await page.locator('[data-notice]').getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('[data-notice]')).toContainText('Restored');
  await expect(task).toContainText('8 steps');
});

test('u undoes the last step; pressing it again goes one step further back', async ({ page }) => {
  const { task } = await finishedRun(page);
  await press(page, 'u');
  await expect(page.locator('[data-notice]')).toContainText('Undid step 8: Accept plus addressing.');
  await expect(task).toContainText('7 steps');
  await press(page, 'u');
  await expect(page.locator('[data-notice]')).toContainText('Undid step 7:');
  await expect(task).toContainText('6 steps');
  await page.locator('[data-notice]').getByRole('button', { name: 'Restore' }).click();
  await expect(task).toContainText('7 steps');
});

test('land says before the click what can be undone, then lands on a new branch', async ({ page }) => {
  const { task } = await finishedRun(page);
  await task.getByRole('button', { name: 'Land…' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Land “Add email validation to the forms”');
  await expect(dialog).toContainText('8 steps in 4 files leave the sandbox as one commit');
  await expect(dialog).toContainText('Reversible: to undo, delete the branch.');
  await expect(dialog).toContainText("Can't be undone from Periphera.");
  await expect(dialog.getByLabel('New branch name')).toHaveValue(/^periphera\/add-email-validation-to-the-forms/);

  await dialog.getByRole('button', { name: /^Land on periphera\// }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-notice]')).toContainText('Landed on periphera/add-email-validation-to-the-forms');
  await expect(task).toContainText('Landed on periphera/');
});
