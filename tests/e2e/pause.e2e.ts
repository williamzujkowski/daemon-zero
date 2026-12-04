/** The persisted pause in a real browser (WCAG 2.2.2, #347): time stops, survives a cold reopen, and resumes. */
import { boot, expect, test } from './helpers';

test('Pause stops the clock, a cold reopen comes back paused with no catch-up, and Resume lets time run', async ({ page }) => {
  await boot(page, 'phase-1-widgets');
  await page.getByTestId('menu-open').click();
  const note = page.getByTestId('menu-time-note');
  await expect(note).toContainText('Pause stops time here and while the game is closed.');
  await page.getByTestId('menu-pause').click();
  await expect(page.getByTestId('menu-pause')).toHaveText('[ RESUME ]');
  await expect(note).toContainText('Time is paused, even while the game is closed.');
  await page.getByRole('button', { name: /^Close/i }).first().click();
  await expect(page.getByTestId('run-paused')).toBeVisible();
  const frozen = await page.getByTestId('sim-time').textContent();
  await page.clock.runFor(30_000);
  await expect(page.getByTestId('sim-time')).toHaveText(frozen ?? '');
  // Unload before advancing the clock so no open app can refresh the pause checkpoint.
  const away = new URL('./__pause-away.html', page.url()).href;
  await page.route(away, (route) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Away from the game</title>',
  }), { times: 1 });
  const leftAt = await page.evaluate(() => Date.now());
  await page.goto(away);
  await page.clock.fastForward(3_600_000);
  await page.goto('./');
  expect(await page.evaluate(() => Date.now()) - leftAt).toBe(3_600_000);
  await expect(page.getByTestId('run-paused')).toBeVisible();
  await expect(page.getByTestId('sim-time')).toHaveText(frozen ?? '');
  await page.getByTestId('menu-open').click();
  await expect(note).toContainText('Time is paused, even while the game is closed.');
  await page.getByTestId('menu-pause').click();
  await page.getByRole('button', { name: /^Close/i }).first().click();
  await expect(page.getByTestId('run-paused')).toHaveCount(0);
  await page.clock.runFor(5_000);
  await expect(page.getByTestId('sim-time')).not.toHaveText(frozen ?? '');
});
