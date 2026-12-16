/**
 * #736 on the production export. E1: a save from a newer build shows the blocking screen and is never written over,
 * through 6 s of live time and a reload. E4: the escape confirms first and starts a run that saves; and the
 * accessibility gates of spec revision 5 D7 (as amended by D12) at 390x844 and 360x640, at 100% and 200% text, for every state,
 * including both refusals (the slot changed, and the slot could not be read again, #757).
 * The reload's probe is answered by page.route here (the first visit is not yet under the worker); the worker itself is E2/E3.
 */
import type { Locator, Page, Route } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { CONTENT } from '../../src/content';
import { importSave, SCHEMA_VERSION, serialize } from '../../src/engine';
import { NEWER_SAVE_TEXT as T } from '../../src/ui/newerSaveText';
import { axeViolations } from './axe';
import { expect, fixtureCode, test } from './helpers';

const SAVE_KEY = 'daemon-zero.save.v1';
const NEXT = SCHEMA_VERSION + 1;
const RAW = (() => {
  const game = { ...JSON.parse(serialize(importSave(fixtureCode('guest-skimmer'), CONTENT))) as object, schemaVersion: NEXT };
  return JSON.stringify({ version: 2, savedAtMs: 1_800_000_000_000, paused: false, game: JSON.stringify(game) });
})();
const GAP = 1;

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

/**
 * Controlled text-only stress at 200%, as tests/e2e/large-text.e2e.ts does it (not browser or native zoom), but as a
 * stylesheet keyed on each text style's class list, so a status or dialog that renders later is doubled before it is
 * focused and scrolled, the way OS text scaling would be in place already.
 */
async function doubleText(page: Page): Promise<void> {
  await page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    let sheet = browser.document.getElementById('double-text') as HTMLElement | null;
    if (sheet === null) {
      sheet = browser.document.createElement('style');
      sheet.id = 'double-text';
      browser.document.head.appendChild(sheet);
    }
    const known = new Set((sheet.dataset.keys ?? '').split('\n').filter(Boolean));
    for (const element of browser.document.querySelectorAll<HTMLElement>('[dir="auto"]')) {
      const key = element.getAttribute('class') ?? '';
      if (known.has(key)) continue;
      known.add(key);
      const style = browser.getComputedStyle(element);
      sheet.textContent += `[dir="auto"][class=${JSON.stringify(key)}] { font-size: ${String(Number.parseFloat(style.fontSize) * 2)}px !important; ` +
        `line-height: ${String(Number.parseFloat(style.lineHeight) * 2)}px !important; }\n`;
    }
    sheet.dataset.keys = [...known].join('\n');
  });
}

/** Top and bottom in the viewport, and the top within its scroll box's content (independent of scrolling). */
function box(locator: Locator) {
  return locator.evaluate((element) => {
    const node = element as unknown as HTMLElement;
    const rect = node.getBoundingClientRect();
    let scroller = node.parentElement as HTMLElement | null;
    while (scroller && !/(auto|scroll)/.test((globalThis as unknown as Window).getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement | null;
    return { top: rect.top, bottom: rect.bottom, height: rect.height, width: rect.width, contentTop: rect.top + (scroller?.scrollTop ?? 0) };
  });
}

async function visible(page: Page, locator: Locator): Promise<void> {
  const { top, bottom } = await box(locator);
  const height = page.viewportSize()?.height ?? 0;
  expect(top).toBeGreaterThanOrEqual(-GAP);
  expect(bottom).toBeLessThanOrEqual(height + GAP);
}

/** ZZ1 N2: the top in view, and the whole of it when it fits. */
async function inView(page: Page, locator: Locator): Promise<void> {
  const { top, bottom, height } = await box(locator);
  const viewport = page.viewportSize()?.height ?? 0;
  expect(top).toBeGreaterThanOrEqual(-GAP);
  expect(top).toBeLessThan(viewport);
  if (height <= viewport) expect(bottom).toBeLessThanOrEqual(viewport + GAP);
}

async function reachable(page: Page, locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  await visible(page, locator);
}

/** Every state: axe clean, 44 px targets, no sideways scroll, names that begin with the visible words. */
async function everyState(page: Page, width: number, doubled: boolean): Promise<void> {
  if (doubled) await doubleText(page);
  expect(await page.evaluate(() => (globalThis as unknown as Window).document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  for (const button of await page.getByRole('button').all()) {
    const size = await box(button);
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
    const [name, text] = await button.evaluate((element) => {
      const node = element as unknown as HTMLElement;
      return [node.getAttribute('aria-label') ?? '', node.textContent];
    });
    const words = text.replace(/[[\]]/g, '').trim().toLowerCase();
    expect(name.toLowerCase().startsWith(words.split(' ')[0] ?? '')).toBe(true);
    expect(name.toLowerCase()).toContain(words);
  }
  expect(await axeViolations(page)).toEqual([]);
}

const CELLS = [
  { width: 390, height: 844, doubled: false }, { width: 390, height: 844, doubled: true },
  { width: 360, height: 640, doubled: false }, { width: 360, height: 640, doubled: true },
];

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
