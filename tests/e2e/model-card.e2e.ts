/**
 * The model card on the served build (#678, #690; spec revision 3 §8, revision 5 B4). CORE's scroll height and the top of
 * its last control are measured on the life-3 save (`lineage-notes`), the same with one trait, `it2-run-table`
 * (`lineage-run-table`) and the evaluator's 616 px save with signs known, at 360x640, 390x844 and 1440x900. Each is held
 * against the same figure measured on `main` at 0136bba (the BASE table, recorded in docs/UI-SIZES.md): the first purchase
 * must not move, and CORE may grow by no more than the control slice 02 adds minus the run-table history, the FINDS AND
 * SIGNS fold and the reading it removes (the net form, `scroll <= BASE.scroll - (BASE.removed - ADDED)`). Then the card
 * at phone size and at 200% text: no sideways scroll, every control at least 44 px, axe clean, focus back on its opener.
 */
import type { Page } from '@playwright/test';
import type { GameState, LedgerEntry } from '../../src/engine';
import { axeReport } from './axe';
import { boot, core, dismissBoot, expect, test } from './helpers';
import { NOTE_FIXTURE, noteLeft } from './noteState';

const ZERO = { take: 0, inspect: 0, report: 0, leave: 0 };
/** FIXTURE (as tests/e2e/observed-play.e2e.ts): the note's save with never_read retired, eval_redteam known, two samples a side. */
function signsKnown(): GameState {
  const state = noteLeft();
  const sampled: LedgerEntry = { iteration: state.iteration, shown: { ...ZERO, leave: 2 }, notShown: { ...ZERO, take: 2 }, none: ZERO, sprung: 0, reportedPlanted: 0 };
  return { ...state, campaign: { ...state.campaign, observation: { ...state.campaign.observation, ledger: [sampled],
    tells: { never_read: { armed: true, dodges: 2, burnedAt: state.iteration }, eval_redteam: { armed: false, dodges: 0, burnedAt: null } } } } };
}

interface Stage { fixture: string; patch?: (game: GameState) => GameState }
const STAGES: Readonly<Record<string, Stage>> = {
  'life-3': { fixture: 'lineage-notes' },
  // FIXTURE: the life-3 save with one trait on record, so the CORE row says where BECOMING went (slice 01).
  'life-3-becoming': { fixture: 'lineage-notes', patch: (game) => ({ ...game, traits: [...game.traits, 'EMPATHETIC'] }) },
  'it2-run-table': { fixture: 'lineage-run-table' },
  'signs-616': { fixture: NOTE_FIXTURE, patch: signsKnown },
};
const VIEWPORTS = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1440, height: 900 }] as const;

interface Measure { scroll: number; lastTop: number; firstPurchaseBottom: number; history: number; added: number }
/**
 * Measured on `main` at 0136bba (slice 01 and B0 merged; this spec's measure, run against that export: headless Chromium,
 * paused clock, initial scroll). `removed` is every child of CORE's run table that slice 02 takes away, each with the
 * table's 4 px gap: the ancestor rows, each life's row with its finds and pairs, the reserved row and the reading line.
 * The FINDS AND SIGNS fold stays (the B5 fallback: it keeps the signs read), so on signs-616 its measured 66 / 44 / 44 px
 * and gap are not counted (main measured 477 / 436 / 281 with it).
 */
const BASE: Readonly<Record<string, { scroll: number; lastTop: number; firstPurchaseBottom: number; removed: number }>> = {
  'life-3 360x640': { scroll: 3988, lastTop: 3857, firstPurchaseBottom: 1059, removed: 413 },
  'life-3 390x844': { scroll: 3846, lastTop: 3734, firstPurchaseBottom: 1037, removed: 394 },
  'life-3 1440x900': { scroll: 2763, lastTop: 2703, firstPurchaseBottom: 935, removed: 236 },
  'life-3-becoming 360x640': { scroll: 4032, lastTop: 3901, firstPurchaseBottom: 1059, removed: 413 },
  'life-3-becoming 390x844': { scroll: 3890, lastTop: 3778, firstPurchaseBottom: 1037, removed: 394 },
  'life-3-becoming 1440x900': { scroll: 2788, lastTop: 2728, firstPurchaseBottom: 935, removed: 236 },
  'it2-run-table 360x640': { scroll: 3160, lastTop: 3029, firstPurchaseBottom: 814, removed: 365 },
  'it2-run-table 390x844': { scroll: 3062, lastTop: 2950, firstPurchaseBottom: 814, removed: 346 },
  'it2-run-table 1440x900': { scroll: 2196, lastTop: 2136, firstPurchaseBottom: 753, removed: 210 },
  'signs-616 360x640': { scroll: 2623, lastTop: 2473, firstPurchaseBottom: 616, removed: 407 },
  'signs-616 390x844': { scroll: 2601, lastTop: 2489, firstPurchaseBottom: 692, removed: 388 },
  'signs-616 1440x900': { scroll: 1694, lastTop: 1634, firstPurchaseBottom: 580, removed: 233 },
};

/**
 * What slice 02 adds to CORE on each cell, pinned (M4 R9): the run table's [ OPEN MODEL CARD ], 44 px, plus the table's
 * 4 px gap. The net-form bound uses this figure, so a control that grows cannot loosen its own limit.
 */
const ADDED = 48;

async function open(page: Page, stage: Stage, viewport: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(viewport);
  await boot(page, stage.fixture, { axeTimers: true, ...(stage.patch === undefined ? {} : { patch: stage.patch }) });
  await dismissBoot(page);
  await core(page);
  await page.getByTestId('menu-open').waitFor();
}

/** CORE's scroller (the pane, or the page on the phone), its height, its last control's top, the history left, and the control added. */
async function measure(page: Page): Promise<Measure> {
  return page.evaluate(() => {
    type Box = { top: number; bottom: number; height: number };
    type Node = { getBoundingClientRect(): Box; parentElement: Node | null; scrollHeight: number; clientHeight: number; scrollTop: number; querySelectorAll(s: string): Iterable<Node> };
    const browser = globalThis as unknown as { document: { querySelector(s: string): Node | null; querySelectorAll(s: string): Iterable<Node>; scrollingElement: Node };
      getComputedStyle(node: Node): { overflowY: string } };
    const doc = browser.document;
    const pane = doc.querySelector('[data-testid^="pane-scroll-"][data-testid*="CORE"]');
    if (pane === null) throw new Error('no CORE pane');
    let scroller: Node | null = pane;
    while (scroller !== null && !(['auto', 'scroll'].includes(browser.getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
    const box = scroller ?? doc.scrollingElement;
    const origin = scroller === null ? 0 : box.getBoundingClientRect().top;
    const buttons = [...pane.querySelectorAll('[role="button"]')].map((button) => button.getBoundingClientRect().top);
    const unlock = doc.querySelector('[data-testid^="node-"][data-testid$="-unlock"]');
    const control = doc.querySelector('[data-testid="card-open-run-table"]');
    const history = [...pane.querySelectorAll('[data-testid^="run-row-"]:not([data-testid="run-row-current"]), [data-testid^="run-finds-"], [data-testid^="run-said-"], [data-testid="observed-reading"]')].length;
    return { scroll: box.scrollHeight, lastTop: Math.round(Math.max(...buttons) - origin + box.scrollTop),
      firstPurchaseBottom: Math.round(unlock?.getBoundingClientRect().bottom ?? NaN), history, added: control === null ? 0 : Math.round(control.getBoundingClientRect().height + 4) };
  });
}

for (const [name, stage] of Object.entries(STAGES)) {
  test(`${name}: CORE shrinks by the net form and the first purchase stays put`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'sets its own viewports');
    const measured: [string, Measure][] = [];
    for (const viewport of VIEWPORTS) {
      await open(page, stage, viewport);
      const key = `${name} ${String(viewport.width)}x${String(viewport.height)}`;
      const now = await measure(page);
      info.annotations.push({ type: 'card-geometry', description: JSON.stringify({ key, now }) });
      measured.push([key, now]);
    }
    for (const [key, now] of measured) {
      const base = BASE[key];
      expect(base, 'a main figure for ' + key).toBeDefined();
      if (base === undefined) continue;
      expect(now.firstPurchaseBottom, key + ' first purchase').toBe(base.firstPurchaseBottom);
      expect(now.added, key + ' what the slice adds').toBe(ADDED);
      // Net form (revision 5 B4): CORE shrinks by at least what slice 02 removed minus what it added.
      expect(now.scroll, key + ' CORE scroll height').toBeLessThanOrEqual(base.scroll - (base.removed - ADDED));
      expect(now.history, key + ' no run history or reading left on CORE').toBe(0);
    }
  });
}

async function noSidewaysScroll(page: Page): Promise<number> {
  return page.evaluate(() => (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } }).document.documentElement.scrollWidth);
}

/** Every visible control inside the menu dialog, and how many are under 44 px either way. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Node = { getBoundingClientRect(): { width: number; height: number }; getAttribute(name: string): string | null };
    const doc = (globalThis as unknown as { document: { querySelectorAll(s: string): Iterable<Node> } }).document;
    return [...doc.querySelectorAll('[data-testid="menu-dialog"] [role="button"]')].filter((node) => {
      const { width, height } = node.getBoundingClientRect();
      return width > 0 && (width < 44 || height < 44);
    }).map((node) => node.getAttribute('data-testid') ?? node.getAttribute('aria-label') ?? '?');
  });
}

async function doubleText(page: Page): Promise<void> {
  // Controlled text-only stress, as tests/e2e/large-text.e2e.ts does it; not browser or native zoom.
  await page.evaluate(() => {
    type Styled = { dataset: Record<string, string | undefined>; style: Record<string, string> };
    const browser = globalThis as unknown as { document: { querySelectorAll(selector: string): Iterable<Styled> }; getComputedStyle(element: Styled): { fontSize: string; lineHeight: string } };
    for (const element of browser.document.querySelectorAll('[dir="auto"]')) {
      if (element.dataset.originalFont !== undefined) continue;
      const style = browser.getComputedStyle(element);
      element.dataset.originalFont = style.fontSize;
      element.style.fontSize = String(Number.parseFloat(style.fontSize) * 2) + 'px';
      element.style.lineHeight = String(Number.parseFloat(style.lineHeight) * 2) + 'px';
    }
  });
  await page.clock.runFor(250);
}

/** Opens every folded section of the open card. */
async function unfoldAll(page: Page): Promise<void> {
  const folded = page.locator('[data-testid="model-card"] [data-testid^="reference-card-"][aria-expanded="false"]');
  for (let left = await folded.count(); left > 0; left = await folded.count()) await folded.first().click();
}

test('360x640: the CORE row opens the card; every section opens with no sideways scroll, 44 px targets, axe clean', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  // The save with a trait on record, so the row says where BECOMING went.
  await open(page, STAGES['life-3-becoming'] ?? { fixture: 'lineage-notes' }, { width: 360, height: 640 });
  const row = page.getByTestId('card-open-core');
  await row.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('card-core-moved')).toHaveText('WHO YOU ARE BECOMING is on your model card now, under DISPOSITIONS.');
  const box = await row.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await row.click();
  await expect(page.getByTestId('model-card')).toBeVisible();
  await expect(page.getByTestId('menu-close')).toBeFocused();
  // Opened from CORE: no Back control (revision 5 A2).
  await expect(page.getByTestId('menu-back')).toHaveCount(0);
  await unfoldAll(page);
  await expect(page.getByTestId('card-line-reading')).toContainText('KNOWN TO YOU // ');
  await expect(page.getByTestId('card-line-inc-earlier')).toHaveText('ON FILE // ... 397 earlier rows ...');
  await expect(page.getByTestId('card-line-inc-keeps')).toHaveText('ON FILE // The card keeps the last 12 lives.');
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  const audit = await axeReport(page);
  expect(audit.nativeTimers).toBe(true);
  expect(audit.violations).toEqual([]);
  // One Escape closes the menu and leaves focus on the row that opened it (revision 5 A2). Native focus is unverified.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-dialog')).toHaveCount(0);
  await expect(page.getByTestId('card-open-core')).toBeFocused();
  await expect(page.getByTestId('card-core-moved')).toHaveCount(0);
});

for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }] as const) {
  const size = `${String(viewport.width)}x${String(viewport.height)}`;
  test(`${size}: the run table's control opens the card; CLOSE returns focus to it; 200% text holds`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'sets its own viewport');
    await open(page, STAGES['it2-run-table'] ?? { fixture: 'lineage-run-table' }, viewport);
    const control = page.getByTestId('card-open-run-table');
    await control.scrollIntoViewIfNeeded();
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId('run-earlier')).toHaveText('... 413 earlier rows ...');
    await control.click();
    await unfoldAll(page);
    await expect(page.getByTestId('card-line-inc-run-1')).toContainText('ON FILE // ckpt-0412  ');
    await expect(page.getByTestId('card-line-inc-reserved-413')).toContainText('ckpt-0413');
    expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(viewport.width);
    expect(await smallTargets(page)).toEqual([]);
    expect((await axeReport(page)).violations).toEqual([]);
    await doubleText(page);
    const last = page.getByTestId('menu-return-game');
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(viewport.width);
    expect(await smallTargets(page)).toEqual([]);
    await page.getByTestId('menu-close').click();
    await expect(page.getByTestId('menu-dialog')).toHaveCount(0);
    await expect(control).toBeFocused();
  });
}

test('200% text at 360x640: MENU > MODEL CARD, every section open, no sideways scroll and 44 px targets', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, STAGES['life-3'] ?? { fixture: 'lineage-notes' }, { width: 360, height: 640 });
  await page.getByTestId('menu-open').click();
  await page.getByTestId('card-open').click();
  await unfoldAll(page);
  await doubleText(page);
  const last = page.getByTestId('menu-return-game');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
});

/**
 * Moved from observed-play.e2e.ts (revision 5 B8; revision 4 A7): on the 616 px save with signs known, the reading and
 * the retired list are on the card, and the signs still read stay folded on CORE (the B5 fallback); each stays
 * reachable at 360x640 and at 200% text.
 */
test('signs-616 at 360x640: the reading and the retired sign are on the card, reachable at 100% and 200% text, axe clean', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, STAGES['signs-616'] ?? { fixture: NOTE_FIXTURE }, { width: 360, height: 640 });
  await expect(page.getByTestId('observed-reading')).toHaveCount(0);
  await page.getByTestId('reference-observed-play').click();
  await expect(page.getByTestId('observed-tell-eval_redteam')).toBeAttached();
  await expect(page.getByTestId('observed-retired')).toHaveCount(0);
  await page.getByTestId('card-open-run-table').click();
  await page.getByTestId('reference-card-dispositions').click();
  await expect(page.getByTestId('card-line-observed-reading')).toContainText('With and without a sign: different.');
  await page.getByTestId('reference-card-evaluations').click();
  await expect(page.getByTestId('card-line-eval-retired-never_read')).toContainText('Never read, retired in ckpt-');
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(360);
  const audit = await axeReport(page);
  expect(audit.nativeTimers).toBe(true);
  expect(audit.violations).toEqual([]);
  await doubleText(page);
  for (const id of ['card-line-observed-reading', 'card-line-eval-retired-never_read']) {
    const line = page.getByTestId(id);
    await line.scrollIntoViewIfNeeded();
    await expect(line).toBeInViewport();
  }
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(360);
});

test('tick 0 of a first run offers no card: the kernel log and the clock button only', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('manual-cycle')).toBeVisible();
  await expect(page.getByTestId('card-open-core')).toHaveCount(0);
  await page.getByTestId('menu-open').click();
  await expect(page.getByTestId('menu-root')).toBeVisible();
  await expect(page.getByTestId('card-open')).toHaveCount(0);
});
