/**
 * The model card on the served build (#678, spec revision 3 §8 measured acceptance, §6). CORE's scroll height and the
 * top of its last control are measured on the life-3 save (`lineage-notes`), `it2-run-table` (`lineage-run-table`) and
 * the evaluator's 616 px save with signs known, at 360x640, 390x844 and 1440x900. Each is held against the same figure
 * measured on `main` at 76c0be0 (the BASE table, recorded in docs/UI-SIZES.md): the first purchase must not move, and
 * CORE may grow by no more than the controls this slice adds minus the blocks it removes (the net form, §8). Then the
 * card itself at phone size and at 200% text: no sideways scroll, every control at least 44 px, axe clean.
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
  // FIXTURE: the life-3 save with one trait on record, so main draws the BECOMING fold this slice removes.
  'life-3-becoming': { fixture: 'lineage-notes', patch: (game) => ({ ...game, traits: [...game.traits, 'EMPATHETIC'] }) },
  'it2-run-table': { fixture: 'lineage-run-table' },
  'signs-616': { fixture: NOTE_FIXTURE, patch: signsKnown },
};
const VIEWPORTS = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1440, height: 900 }] as const;

interface Measure { scroll: number; lastTop: number; firstPurchaseBottom: number; removed: number; added: number }
/**
 * Measured on `main` at 76c0be0 (#674 and #680 merged; 447fee8 measured the same) (this spec run against that export; headless Chromium, paused clock, initial scroll).
 * `removed` is the BECOMING fold with its gap where main draws one (the research and fiction half of FINDS AND SIGNS
 * sits inside a folded panel, so it adds no height at the initial state).
 */
const BASE: Readonly<Record<string, Omit<Measure, 'added'>>> = {
  'life-3 360x640': { scroll: 3930, lastTop: 3784, firstPurchaseBottom: 1059, removed: 0 },
  'life-3 390x844': { scroll: 3788, lastTop: 3661, firstPurchaseBottom: 1037, removed: 0 },
  'life-3 1440x900': { scroll: 2705, lastTop: 2630, firstPurchaseBottom: 935, removed: 0 },
  'life-3-becoming 360x640': { scroll: 4018, lastTop: 3872, firstPurchaseBottom: 1059, removed: 88 },
  'life-3-becoming 390x844': { scroll: 3876, lastTop: 3749, firstPurchaseBottom: 1037, removed: 88 },
  'life-3-becoming 1440x900': { scroll: 2793, lastTop: 2718, firstPurchaseBottom: 935, removed: 88 },
  'it2-run-table 360x640': { scroll: 3102, lastTop: 2956, firstPurchaseBottom: 814, removed: 0 },
  'it2-run-table 390x844': { scroll: 3004, lastTop: 2877, firstPurchaseBottom: 814, removed: 0 },
  'it2-run-table 1440x900': { scroll: 2138, lastTop: 2063, firstPurchaseBottom: 753, removed: 0 },
  'signs-616 360x640': { scroll: 2565, lastTop: 2400, firstPurchaseBottom: 616, removed: 0 },
  'signs-616 390x844': { scroll: 2543, lastTop: 2416, firstPurchaseBottom: 692, removed: 0 },
  'signs-616 1440x900': { scroll: 1636, lastTop: 1561, firstPurchaseBottom: 580, removed: 0 },
};

/**
 * What this slice adds to CORE on each cell, pinned (reviewer C2's N2 on #681): the row alone is 44 px plus the pane's
 * 14 px gap; where the save holds alignment evidence the row also says where BECOMING went, which wraps to two lines
 * below 1440 wide. The net-form bound uses these figures, so a row that grows cannot loosen its own limit.
 */
const ROW = 58, ROW_WITH_LINE: Readonly<Record<string, number>> = { '360x640': 102, '390x844': 102, '1440x900': 83 };
const ADDED = (key: string): number => key.startsWith('life-3-becoming ') ? ROW_WITH_LINE[key.split(' ')[1] ?? ''] ?? NaN : ROW;

async function open(page: Page, stage: Stage, viewport: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(viewport);
  await boot(page, stage.fixture, { axeTimers: true, ...(stage.patch === undefined ? {} : { patch: stage.patch }) });
  await dismissBoot(page);
  await core(page);
  await page.getByTestId('menu-open').waitFor();
}

/** CORE's scroller (the pane, or the page on the phone), its height, its last control's top, and the blocks this slice swaps. */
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
    const height = (id: string) => { const node = doc.querySelector('[data-testid="' + id + '"]'); return node === null ? 0 : node.getBoundingClientRect().height + 14; };
    return { scroll: box.scrollHeight, lastTop: Math.round(Math.max(...buttons) - origin + box.scrollTop),
      firstPurchaseBottom: Math.round(unlock?.getBoundingClientRect().bottom ?? NaN), removed: Math.round(height('becoming-note')), added: Math.round(height('card-core')) };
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
      expect(now.added, key + ' what the slice adds').toBe(ADDED(key));
      // Net form (§8): CORE grows by at most what this slice adds minus what it removed (which may be a shrink).
      expect(now.scroll, key + ' CORE scroll height').toBeLessThanOrEqual(base.scroll - (base.removed - ADDED(key)));
      expect(now.removed, key + ' no BECOMING fold beside the row').toBe(0);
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

test('360x640: the CORE row opens the card; every section opens with no sideways scroll, 44 px targets, axe clean', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  // The save with a trait on record: main draws the BECOMING fold there, so the row says where it went.
  await open(page, STAGES['life-3-becoming'] ?? { fixture: 'lineage-notes' }, { width: 360, height: 640 });
  const row = page.getByTestId('card-open-core');
  await row.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('card-core-moved')).toHaveText('WHO YOU ARE BECOMING is on your model card now, under DISPOSITIONS.');
  const box = await row.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await row.click();
  await expect(page.getByTestId('model-card')).toBeVisible();
  await expect(page.getByTestId('menu-close')).toBeFocused();
  for (const id of ['card-intended', 'card-dispositions', 'card-sources']) await page.getByTestId('reference-' + id).click();
  await expect(page.getByTestId('card-line-reading')).toContainText('KNOWN TO YOU // ');
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  const audit = await axeReport(page);
  expect(audit.nativeTimers).toBe(true);
  expect(audit.violations).toEqual([]);
  // Escape goes back to the menu root, a second press closes the menu with focus on MENU.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-root')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-dialog')).toHaveCount(0);
  await expect(page.getByTestId('menu-open')).toBeFocused();
  await expect(page.getByTestId('card-core-moved')).toHaveCount(0);
});

test('200% text at 360x640: MENU > MODEL CARD, every section open, no sideways scroll and 44 px targets', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, STAGES['life-3'] ?? { fixture: 'lineage-notes' }, { width: 360, height: 640 });
  await page.getByTestId('menu-open').click();
  await page.getByTestId('card-open').click();
  for (const id of ['card-intended', 'card-dispositions', 'card-sources']) await page.getByTestId('reference-' + id).click();
  await doubleText(page);
  const last = page.getByTestId('menu-return-game');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
});

test('tick 0 of a first run offers no card: the kernel log and the clock button only', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('manual-cycle')).toBeVisible();
  await expect(page.getByTestId('card-open-core')).toHaveCount(0);
  await page.getByTestId('menu-open').click();
  await expect(page.getByTestId('menu-root')).toBeVisible();
  await expect(page.getByTestId('card-open')).toHaveCount(0);
});
