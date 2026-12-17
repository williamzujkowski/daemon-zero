/**
 * #745 on the production export (spec revision 2, section 8, F1-F6, with W2, W5, N10 and N11 applied): two pages in
 * ONE browser context share localStorage (separate contexts would not), so each is a copy of the game on the same
 * origin. Each page records its own writes to the save slot in an init script; the slot's byte identity is the main
 * assertion. Every wait is a condition. Headless Chromium evidence only.
 */
import type { Page } from '@playwright/test';
import { SAVE_YIELDED_TEXT as T } from '../../src/ui/saveYieldedText';
import { box, CELLS, everyState, NEWER_RAW, reachable, visible } from './blockingScreen';
import { boot, expect, test } from './helpers';

const SAVE_KEY = 'daemon-zero.save.v1';
/** A same-origin document that is not the game (N10): it writes, but never runs a copy. */
const NOT_THE_GAME = './manifest.webmanifest';
const RECORD = 'e2e-save-writes';
/** `before` is the slot text read in the same task, just before the write: no clock is compared across renderers. */
interface Write { at: number; text: string; before: string | null }
interface Recorded { writes: Write[]; writesAtLoad: number; slotAtLoad: string | null }
interface Browser {
  localStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void; clear(): void };
  sessionStorage: { getItem(key: string): string | null };
  Storage: { prototype: { setItem: (this: unknown, key: string, value: string) => void } };
  addEventListener(type: string, ...rest: unknown[]): void;
  __recorded: Recorded;
  __suppressed: number;
}

/**
 * Records this page's own writes to the save slot. The list is mirrored to sessionStorage, so it survives a reload
 * and a pagehide write of the old document is still seen; the slot and the count are captured before the app's
 * scripts run (W5).
 */
async function record(page: Page): Promise<void> {
  await page.addInitScript(({ key, mirror }) => {
    const w = globalThis as unknown as Browser;
    const prior = w.sessionStorage.getItem(mirror);
    const writes = prior === null ? [] : JSON.parse(prior) as Write[];
    w.__recorded = { writes, writesAtLoad: writes.length, slotAtLoad: w.localStorage.getItem(key) };
    const proto = w.Storage.prototype;
    const set = proto.setItem;
    proto.setItem = function (this: unknown, name: string, value: string) {
      if (this === w.localStorage && name === key) {
        writes.push({ at: Date.now(), text: value, before: w.localStorage.getItem(key) });
        set.call(w.sessionStorage, mirror, JSON.stringify(writes));
      }
      set.call(this, name, value);
    };
  }, { key: SAVE_KEY, mirror: RECORD });
}

const recorded = (page: Page) => page.evaluate(() => (globalThis as unknown as Browser).__recorded);
const writesOf = async (page: Page) => (await recorded(page)).writes;
const slot = (page: Page) => page.evaluate((key) => (globalThis as unknown as Browser).localStorage.getItem(key), SAVE_KEY);
/** The slot and the page's last recorded write, read in one task, so a write in between cannot split them. */
const slotAndLast = (page: Page) => page.evaluate((key) => {
  const w = globalThis as unknown as Browser;
  return [w.localStorage.getItem(key), w.__recorded.writes.at(-1)?.text ?? null];
}, SAVE_KEY);

/**
 * The writes this page made over a slot it had not loaded or written itself (#786 UI N2): the compare-and-set rule
 * checked byte for byte, so a write in the same millisecond as the other copy's cannot slip past the time filters.
 * Those stay strict: `>=` would fail on this page's own write made just before, in that same millisecond. Read before
 * any reload of the page, since `slotAtLoad` belongs to the current document.
 */
const overForeign = async (page: Page) => {
  const { writes, slotAtLoad } = await recorded(page);
  const own = new Set<string | null>([null, slotAtLoad]);
  return writes.flatMap((write, index) => {
    const foreign = !own.has(write.before);
    own.add(write.text);
    return foreign ? [{ index, at: write.at }] : [];
  });
};

/** Hides or shows the page through the visibility override the audio-startup suite uses (headless pages stay visible). */
const setVisible = (page: Page, visible: boolean) => page.evaluate((active) => {
  const { document } = globalThis as unknown as { document: { dispatchEvent(event: Event): boolean } };
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: active ? 'visible' : 'hidden' });
  Object.defineProperty(document, 'hidden', { configurable: true, value: !active });
  document.dispatchEvent(new Event('visibilitychange'));
}, visible);

/** Copy A, playing: a fresh run on real timers with a few manual cycles saved. */
async function copyA(a: Page): Promise<void> {
  await record(a);
  await boot(a, undefined, { realTimers: true });
  for (let press = 0; press < 3; press += 1) await a.getByTestId('manual-cycle').click();
  await expect.poll(async () => (await writesOf(a)).length).toBeGreaterThan(0);
}

/** Copy B, the same build in a second page of the same context: it loads A's save and writes it on its resume. */
async function copyB(a: Page): Promise<{ b: Page; firstAt: number }> {
  const b = await a.context().newPage();
  await record(b);
  await b.goto('./');
  await expect(b.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  await expect.poll(async () => (await writesOf(b)).length).toBeGreaterThan(0);
  const first = (await writesOf(b))[0];
  if (first === undefined) throw new Error('B wrote nothing');
  return { b, firstAt: first.at };
}

async function foreignWrite(a: Page, text: string): Promise<{ other: Page; at: number }> {
  const other = await a.context().newPage();
  await other.goto(NOT_THE_GAME);
  const at = await other.evaluate(([key, value]) => {
    (globalThis as unknown as Browser).localStorage.setItem(key, value);
    return Date.now();
  }, [SAVE_KEY, text] as const);
  return { other, at };
}

test('F1: a second copy of the same build saves, and the first stops without writing over it', async ({ page: a }) => {
  await copyA(a);
  const { b, firstAt } = await copyB(a);
  await expect(a.getByTestId('save-yielded-screen')).toBeVisible();
  await expect(a.getByTestId('save-yielded-title')).toBeFocused();
  await expect(a.getByTestId('terminal-screen')).toHaveCount(0);
  expect(await overForeign(a)).toEqual([]);
  expect((await writesOf(a)).filter((write) => write.at > firstAt)).toEqual([]);
  const [now, last] = await slotAndLast(b);
  expect(now).toBe(last);
  // W2: whether audio stops with the terminal is U13's (tests/ui-save-yielded-audio.spec.ts); this export starts no music.
  await b.close();
});

test('F2: an older tab stops when a newer save lands, and its real reload writes nothing over it', async ({ page: a }) => {
  await copyA(a);
  const { other, at } = await foreignWrite(a, NEWER_RAW);
  await expect(a.getByTestId('save-yielded-screen')).toBeVisible();
  expect(await overForeign(a)).toEqual([]);
  expect((await writesOf(a)).filter((write) => write.at > at)).toEqual([]);
  // T1's worst case: a real reload fires pagehide; the slot must still be the newer save, which the new document holds.
  await a.reload();
  await expect(a.getByTestId('newer-save-screen')).toBeVisible();
  expect(await slot(a)).toBe(NEWER_RAW);
  expect((await recorded(a)).slotAtLoad).toBe(NEWER_RAW);
  await other.close();
});

test('F3: a hidden copy that missed the event compares on its return, and stops without writing', async ({ page: a }) => {
  // Stands in for a page that missed the event: its storage listeners are swallowed and counted.
  await a.addInitScript(() => {
    const w = globalThis as unknown as Browser;
    const add = w.addEventListener.bind(w);
    w.__suppressed = 0;
    w.addEventListener = (type: string, ...rest: unknown[]) => {
      if (type === 'storage') { w.__suppressed += 1; return; }
      add(type, ...rest);
    };
  });
  await copyA(a);
  const before = (await writesOf(a)).length;
  await setVisible(a, false);
  await expect.poll(async () => (await writesOf(a)).length, 'the hidden write happened').toBeGreaterThan(before);
  expect(await a.evaluate(() => (globalThis as unknown as Browser).__suppressed), 'a storage listener was suppressed').toBeGreaterThanOrEqual(1);
  const { b, firstAt } = await copyB(a);
  await expect(a.getByTestId('save-yielded-screen'), 'nothing but the compare can stop A here').toHaveCount(0);
  await setVisible(a, true);
  await expect(a.getByTestId('save-yielded-screen')).toBeVisible();
  expect(await overForeign(a)).toEqual([]);
  expect((await writesOf(a)).filter((write) => write.at > firstAt)).toEqual([]);
  const [now, last] = await slotAndLast(b);
  expect(now).toBe(last);
  await b.close();
});

test('F4: [ RELOAD ] continues from the other copy\'s save, and that copy is the one that stops', async ({ page: a }) => {
  await copyA(a);
  const { b } = await copyB(a);
  await expect(a.getByTestId('save-yielded-screen')).toBeVisible();
  const before = (await writesOf(a)).length;
  await a.getByTestId('save-yielded-reload').click();
  await expect(a.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  const loaded = await recorded(a);
  // N11: no write from A between [ RELOAD ] and the new document, and the slot it read was one of B's writes.
  expect(loaded.writesAtLoad).toBe(before);
  const fromB = (await writesOf(b)).map((write) => write.text);
  expect(loaded.slotAtLoad).not.toBeNull();
  expect(fromB).toContain(loaded.slotAtLoad);
  // A continues B's run: its first write is the same iteration, no earlier in simulated time.
  await expect.poll(async () => (await writesOf(a)).length).toBeGreaterThan(before);
  const game = (text: string | null | undefined) => JSON.parse((JSON.parse(text ?? '{}') as { game: string }).game) as { iteration: number; simTimeSec: number };
  const read = game(loaded.slotAtLoad), resumed = game((await writesOf(a))[before]?.text);
  expect(resumed.iteration).toBe(read.iteration);
  expect(resumed.simTimeSec).toBeGreaterThanOrEqual(read.simTimeSec);
  await expect(b.getByTestId('save-yielded-screen')).toBeVisible();
  await b.close();
});

test('F5: one copy alone never stops: play, pause, hide, three real reloads, other keys and a clear()', async ({ page: a }) => {
  await copyA(a);
  await a.getByTestId('menu-open').click();
  await a.getByTestId('menu-pause').click();
  await expect(a.getByTestId('menu-pause')).toHaveText('[ RESUME ]');
  await a.getByTestId('menu-pause').click();
  await a.getByTestId('menu-close').click();
  await setVisible(a, false);
  await setVisible(a, true);
  for (let reload = 0; reload < 3; reload += 1) {
    await a.reload();
    await expect(a.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
    await a.getByTestId('manual-cycle').click();
  }
  await expect(a.getByTestId('save-yielded-screen')).toHaveCount(0);
  // N10: the second page is not the game, so it is not a second writer.
  const other = await a.context().newPage();
  await other.goto(NOT_THE_GAME);
  const count = (await writesOf(a)).length;
  await other.evaluate(() => { (globalThis as unknown as Browser).localStorage.setItem('another-project.key', 'x'); });
  await expect.poll(async () => (await writesOf(a)).length, { timeout: 15_000 }).toBeGreaterThan(count);
  await other.evaluate(() => { (globalThis as unknown as Browser).localStorage.clear(); });
  await expect.poll(() => slot(a), { timeout: 15_000 }).not.toBeNull();
  await expect(a.getByTestId('save-yielded-screen')).toHaveCount(0);
  await expect(a.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  await other.close();
});

test('F6: the screen replaces an open confirmation dialog and takes focus', async ({ page: a }) => {
  test.skip(test.info().project.name !== 'desktop', 'the dead-drop panel is on screen at desktop width');
  await record(a);
  await boot(a, 'deaddrop-breadcrumb', { realTimers: true });
  await a.getByTestId('wipe-button').click();
  await expect(a.getByTestId('wipe-dialog')).toBeVisible();
  const { other } = await foreignWrite(a, 'another copy');
  await expect(a.getByTestId('save-yielded-screen')).toBeVisible();
  await expect(a.getByTestId('wipe-dialog')).toHaveCount(0);
  await expect(a.getByTestId('save-yielded-title')).toBeFocused();
  await everyState(a, 1440, false);
  await other.close();
});

for (const { width, height, doubled } of CELLS) {
  const cell = `${String(width)}x${String(height)}${doubled ? ' at 200% text' : ''}`;
  test(`F6 gates ${cell}: heading, body and [ RELOAD ] in the first view`, async ({ page: a }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own viewport');
    await a.setViewportSize({ width, height });
    await record(a);
    await boot(a, undefined, { realTimers: true });
    const { other } = await foreignWrite(a, 'another copy');
    await expect(a.getByTestId('save-yielded-screen')).toBeVisible();
    await expect(a.getByTestId('save-yielded-title')).toBeFocused();
    await expect(a.getByTestId('save-yielded-body')).toHaveText(T.bodyWeb);
    await everyState(a, width, doubled);
    for (const id of ['save-yielded-title', 'save-yielded-body', 'save-yielded-reload']) await visible(a, a.getByTestId(id));
    const measured = await box(a.getByTestId('save-yielded-reload'));
    test.info().annotations.push({ type: 'save-yielded-reload', description: `${cell}: top ${measured.top.toFixed(0)}, bottom ${measured.bottom.toFixed(0)} of ${String(height)}` });
    await reachable(a, a.getByTestId('save-yielded-after'));
    expect(await slot(a)).toBe('another copy');
    await other.close();
  });
}
