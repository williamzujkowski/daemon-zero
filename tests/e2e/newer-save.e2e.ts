/**
 * #736 on the production export. E1: a save from a newer build shows the blocking screen and is never written over,
 * through 6 s of live time and a reload. E4: the escape confirms first and starts a run that saves; and the
 * accessibility gates of spec revision 5 D7 (as amended by D12) at 390x844 and 360x640, at 100% and 200% text, for every state,
 * including both refusals (the slot changed, and the slot could not be read again, #757).
 * The reload's probe is answered by page.route here (the first visit is not yet under the worker); the worker itself is E2/E3.
 */
import type { Page, Route } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { SCHEMA_VERSION } from '../../src/engine';
import { NEWER_SAVE_TEXT as T } from '../../src/ui/newerSaveText';
import { box, CELLS, everyState, GAP, inView, NEWER_RAW, reachable, visible } from './blockingScreen';
import { expect, test } from './helpers';

const SAVE_KEY = 'daemon-zero.save.v1';
const NEXT = SCHEMA_VERSION + 1;
const RAW = NEWER_RAW;

/** Seeds the newer save once per tab (a reload keeps what the page left), and optionally a past reload attempt. */
async function open(page: Page, options: { attempted?: boolean } = {}): Promise<void> {
  await page.addInitScript(({ key, raw, attempted, version }) => {
    const browser = globalThis as unknown as { sessionStorage: Storage; localStorage: Storage };
    if (browser.sessionStorage.getItem('newer-save-seeded') !== null) return;
    browser.sessionStorage.setItem('newer-save-seeded', '1');
    browser.localStorage.setItem(key, raw);
    if (attempted) browser.sessionStorage.setItem('daemon-zero.update-attempt', 'game:' + String(version));
  }, { key: SAVE_KEY, raw: RAW, attempted: options.attempted === true, version: NEXT });
  await page.goto('./');
  await expect(page.getByTestId('newer-save-screen')).toBeVisible();
}

const stored = (page: Page, key: string) => page.evaluate((name) => (globalThis as unknown as Window).localStorage.getItem(name), key);

test('E1: the screen holds a newer save through live time and a reload, with nothing written', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('newer-save-title')).toBeFocused();
  await expect(page.locator('#boot')).toBeHidden();
  await expect(page.getByTestId('terminal-screen')).toHaveCount(0);
  await page.waitForTimeout(6000);
  await page.reload();
  await expect(page.getByTestId('newer-save-screen')).toBeVisible();
  expect(await stored(page, SAVE_KEY)).toBe(RAW);
  expect(await stored(page, 'daemon-zero.save.corrupt-backup')).toBeNull();
  await expect(page.getByTestId('terminal-screen')).toHaveCount(0);
});

test('E4: the escape confirms first, CANCEL returns focus, CONFIRM starts a saved run', async ({ page }) => {
  await open(page);
  await page.getByTestId('newer-save-reset').click();
  await expect(page.getByTestId('newer-save-reset-title')).toBeFocused();
  await expect(page.getByTestId('newer-save-reset-no-undo')).toHaveText(T.noUndo);
  const order = await page.getByTestId('newer-save-reset-dialog').getByRole('button').evaluateAll((nodes) => nodes.map((node) => (node as unknown as HTMLElement).getAttribute('data-testid')));
  expect(order).toEqual(['newer-save-reset-cancel', 'newer-save-reset-confirm']);
  await page.getByTestId('newer-save-reset-cancel').click();
  await expect(page.getByTestId('newer-save-reset')).toBeFocused();
  expect(await stored(page, SAVE_KEY)).toBe(RAW);
  await page.getByTestId('newer-save-reset').click();
  await page.getByTestId('newer-save-reset-confirm').click();
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  const written = JSON.parse(await stored(page, SAVE_KEY) ?? '{}') as { game: string };
  expect(JSON.parse(written.game)).toMatchObject({ schemaVersion: SCHEMA_VERSION });
  await page.reload();
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId('newer-save-screen')).toHaveCount(0);
});

for (const { width, height, doubled } of CELLS) {
  const cell = `${String(width)}x${String(height)}${doubled ? ' at 200% text' : ''}`;
  const tight = width === 360 && doubled;
  test(`E4 gates ${cell}: initial, checking, results, confirmation and refusal`, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own viewport');
    await page.setViewportSize({ width, height });
    // A 200 that is not the game's shell: Unreachable, without the console error an aborted request logs.
    const portal = (route: Route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in</body></html>' });
    let hold: (route: Route) => Promise<void> = portal;
    let pending: Route | null = null;
    await page.route(/\?fresh=1$/, async (route) => { await hold(route); });
    await open(page);
    const title = page.getByTestId('newer-save-title'), reload = page.getByTestId('newer-save-reload');
    const status = page.getByTestId('newer-save-status'), escape = page.getByTestId('newer-save-reset');
    await expect(title).toBeFocused();
    await everyState(page, width, doubled);
    for (const id of ['newer-save-title', 'newer-save-body', 'newer-save-reload']) await visible(page, page.getByTestId(id));
    // D12: at 200% text the escape is reachable; the primary above stays visible in every cell.
    if (doubled) await reachable(page, escape); else await visible(page, escape);
    const primaryTop = (await box(reload)).contentTop;

    // Checking: the press is held at the network; focus and the primary stay put, a second press is ignored.
    let probes = 0;
    hold = (route) => { probes += 1; pending = route; return Promise.resolve(); };
    await reload.focus();
    await reload.press('Enter');
    await expect(status).toHaveText(T.checking);
    await expect(reload).toBeFocused();
    await expect(reload).toHaveAttribute('aria-disabled', 'true');
    await reload.press('Enter');
    expect(probes).toBe(1);
    await everyState(page, width, doubled);
    expect(Math.abs((await box(reload)).contentTop - primaryTop)).toBeLessThanOrEqual(GAP);

    // Unreachable, then Newest available: the status takes focus and comes into view; the primary has not moved.
    await ((pending as Route | null) === null ? Promise.resolve() : portal(pending as unknown as Route));
    for (const [answer, text] of [[null, T.unreachable], [(route: Route) => route.fallback(), T.newest]] as const) {
      if (answer !== null) { hold = answer; await reload.click(); }
      await expect(status).toHaveText(text);
      await expect(status).toBeFocused();
      await everyState(page, width, doubled);
      await inView(page, status);
      expect(Math.abs((await box(reload)).contentTop - primaryTop)).toBeLessThanOrEqual(GAP);
    }

    // The confirmation: title focused, CANCEL then CONFIRM, and CANCEL or Escape returns focus to the escape.
    for (const close of ['cancel', 'Escape'] as const) {
      await escape.scrollIntoViewIfNeeded();
      await escape.click();
      await expect(page.getByTestId('newer-save-reset-title')).toBeFocused();
      if (close === 'cancel') {
        await everyState(page, width, doubled);
        // D12: CANCEL stays visible except at 360x640 200%; CONFIRM is reachable at 200%.
        if (tight) await reachable(page, page.getByTestId('newer-save-reset-cancel'));
        else await visible(page, page.getByTestId('newer-save-reset-cancel'));
        if (doubled) await reachable(page, page.getByTestId('newer-save-reset-confirm'));
        else await visible(page, page.getByTestId('newer-save-reset-confirm'));
        await page.getByTestId('newer-save-reset-cancel').click();
      } else await page.keyboard.press('Escape');
      await expect(page.getByTestId('newer-save-reset-dialog')).toHaveCount(0);
      await expect(escape).toBeFocused();
    }

    // A slot another copy wrote to: refused, nothing written, the refusal focused and in view.
    await page.evaluate(([key, value]) => { (globalThis as unknown as Window).localStorage.setItem(key, value); }, [SAVE_KEY, RAW + ' '] as const);
    await escape.click();
    await page.getByTestId('newer-save-reset-confirm').click();
    await expect(status).toHaveText('The save changed while this was open. Reload the game.');
    await expect(status).toBeFocused();
    await everyState(page, width, doubled);
    await inView(page, status);
    expect(await stored(page, SAVE_KEY)).toBe(RAW + ' ');

    // The slot cannot be read again (#757): the read-failure refusal, nothing erased, focused and in view, as above.
    await page.evaluate((key) => {
      const storage = (globalThis as unknown as { Storage: { prototype: { getItem: (this: unknown, name: string) => string | null } } }).Storage.prototype;
      const read = storage.getItem;
      (globalThis as unknown as Record<string, unknown>).restoreGetItem = () => { storage.getItem = read; };
      storage.getItem = function (this: unknown, name: string) {
        if (name === key) throw new Error('denied');
        return read.call(this, name);
      };
    }, SAVE_KEY);
    await escape.click();
    await page.getByTestId('newer-save-reset-confirm').click();
    await expect(status).toHaveText('The save could not be read again, so nothing was erased. Reload the game.');
    await expect(status).toBeFocused();
    await everyState(page, width, doubled);
    await inView(page, status);
    await page.evaluate(() => { ((globalThis as unknown as Record<string, unknown>).restoreGetItem as () => void)(); });
    expect(await stored(page, SAVE_KEY)).toBe(RAW + ' ');
  });

  test(`E4 gates ${cell}: still older after a reload, heading first`, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own viewport');
    await page.setViewportSize({ width, height });
    await open(page, { attempted: true });
    await expect(page.getByTestId('newer-save-title')).toBeFocused();
    await expect(page.getByTestId('newer-save-status')).toHaveText(T.stillOlder);
    await everyState(page, width, doubled);
    await reachable(page, page.getByTestId('newer-save-status'));
  });
}
