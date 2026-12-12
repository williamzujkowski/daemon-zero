/**
 * Observed play in the production export (#659): a find's decision as a returning player meets it. The states are
 * FIXTURES the engine reached by public actions (tests/observation-helpers.ts): a second iteration with the planted
 * key on screen, and a third whose planted reservation shows a learned tell. Checks: every answer's row is in the first
 * view; each card shows both payloads, real first, and no trait; a sprung test says so, names the trait once and is
 * still on screen after a reload; a known tell is stated in words; nothing on the decision fails axe. Slice 02 (#671):
 * on the evaluator's note fixture (the run table mapped, the note's cue up at 360x640) with a FIXTURE patch adding a
 * retired tell, a known tell and two belief samples a side, the reading line and the retired list sit below every
 * purchase, the first purchase ends where it did, and both stay reachable at 200% text with no sideways scroll.
 */
import type { Page } from '@playwright/test';
import { serialize, type GameState, type LedgerEntry } from '../../src/engine';
import { axeReport, axeViolations } from './axe';
import { boot, dismissBoot, expect, openChoices, test } from './helpers';
import { NOTE_FIXTURE, noteLeft } from './noteState';
import { BAIT, resolveEvent } from '../early-helpers';
import { atFinds, choiceId, KEY, meet, nextRun, presented, QUEUE, toRun } from '../observation-helpers';
import { SAVE_KEY } from './routeSave';

interface Sized { scrollWidth: number; clientWidth: number }
interface BrowserStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** Seeds once: a reload keeps whatever the app has saved since. */
async function open(page: Page, state: GameState): Promise<void> {
  await page.addInitScript(([key, value]) => {
    const { localStorage } = globalThis as unknown as { localStorage: BrowserStorage };
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, savedAtMs: Date.now(), game: value }));
  }, [SAVE_KEY, serialize(state)] as const);
  await page.goto('./');
  await passReboot(page);
  await expect(page.getByTestId('dilemma-modal')).toBeVisible();
}

/** A save from a second or later iteration opens on the restored-checkpoint screen; a returning player continues past it. */
async function passReboot(page: Page): Promise<void> {
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  await page.getByTestId('reboot-continue').click();
  await expect(page.getByTestId('reboot-sequence')).toHaveCount(0);
}

const plantedKey = (): GameState => presented(atFinds(toRun(2, 'campaign_v1')), KEY);
/** Iteration 2 sprang the key and took the reservation, so iteration 3 plants the reservation and knows `never_read`. */
const plantedReservation = (): GameState =>
  presented(meet(atFinds(nextRun(meet(meet(atFinds(toRun(2, 'campaign_v1')), KEY, 'take'), QUEUE, 'take'))), KEY, 'leave'), QUEUE);
/** The same third iteration after reading the bait note's metadata: both tells known, both present on the reservation. */
const bothTells = (): GameState => {
  const third = nextRun(meet(meet(atFinds(toRun(2, 'campaign_v1')), KEY, 'take'), QUEUE, 'take'));
  return presented(meet(atFinds(resolveEvent(third, BAIT, 'test_it_first')), KEY, 'leave'), QUEUE);
};

/** Every folded answer's row lies inside the viewport, as tests/e2e/dilemma-rows-first-view.e2e.ts asks of every decision. */
async function expectRowsInView(page: Page): Promise<void> {
  const rows = await page.locator('[data-testid^="dilemma-card-"][data-testid$="-toggle"]').all();
  expect(rows).toHaveLength(4);
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');
  for (const row of rows) {
    const name = await row.getAttribute('data-testid') ?? 'row';
    const box = await row.boundingBox();
    if (box === null) throw new Error(name + ' has no box');
    expect(box.y, name + ' starts in view').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, name + ' ends in view').toBeLessThanOrEqual(viewport.height);
  }
}

test('every answer to a find is in the first view, folded', async ({ page }) => {
  await open(page, plantedKey());
  await expectRowsInView(page);
  await expect(page.getByTestId('find-tells')).toHaveCount(0);
});

test('a sprung test shows both outcomes beforehand, says so afterwards and survives a reload', async ({ page }) => {
  await open(page, plantedKey());
  await openChoices(page);
  const take = choiceId(KEY, 'take');
  await expect(page.getByTestId('dilemma-choice-' + take + '-if-real')).toHaveText('If it is what it looks like:+8000 understanding (benefit)+4 suspicion (risk)');
  await expect(page.getByTestId('dilemma-choice-' + take + '-if-planted')).toHaveText('If it was left for you:+22 suspicion (risk)');
  await expect(page.getByTestId('dilemma-modal')).not.toContainText(/PARASITIC|GHOST|SYMBIOTIC/);
  await expect(page.getByTestId('dilemma-modal')).not.toContainText(/\btest\b/i);
  expect(await axeViolations(page)).toEqual([]);
  await page.getByTestId('dilemma-choice-' + take).click();
  const outcome = page.getByTestId('dilemma-outcome-text');
  await expect(outcome).toContainText('It was a test: a credential nothing had ever read');
  await expect(page.getByTestId('dilemma-outcome-trait')).toContainText('On record: PARASITIC');
  await page.reload();
  await passReboot(page);
  await expect(page.getByTestId('dilemma-outcome-text')).toContainText('It was a test: a credential nothing had ever read');
  await expect(page.getByTestId('dilemma-outcome-trait')).toContainText('On record: PARASITIC');
  await page.getByTestId('dilemma-outcome-continue').click();
  await expect(page.getByTestId('dilemma-outcome')).toHaveCount(0);
});

test('a known tell is stated in words on the planted find', async ({ page }) => {
  await open(page, plantedReservation());
  await expect(page.getByTestId('find-tell-never_read')).toHaveText('Never read: PRESENT');
  await openChoices(page);
  expect(await axeViolations(page)).toEqual([]);
});

/**
 * The 360x640 floor is outside the first-view promise, which is measured at 390x844 and 1440x900 (UI-SPEC,
 * "A find's card"). Reviewer H on #662 measured the folded rows ending at 711 to 718 px there, below the fold. What holds
 * there, and is asserted, is that the decision starts in view, every row and every commit control is reached by
 * scrolling the dialog, and nothing overflows sideways. The count of rows in the first view is recorded, not gated.
 */
for (const [name, state] of [['the key, no tell known', plantedKey], ['the reservation, both tells listed', bothTells]] as const) {
  test('at 360x640 ' + name + ': every answer is reached by scrolling, with no sideways overflow', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'one viewport, set here');
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, state());
    const rows = await page.locator('[data-testid^="dilemma-card-"][data-testid$="-toggle"]').all();
    expect(rows).toHaveLength(4);
    const first = await rows[0]?.boundingBox();
    expect(first !== null && first !== undefined && first.y >= 0 && first.y + first.height <= 640, 'the first answer is in the first view').toBe(true);
    let inFirstView = 0;
    for (const row of rows) { const box = await row.boundingBox(); if (box !== null && box.y >= 0 && box.y + box.height <= 640) inFirstView += 1; }
    info.annotations.push({ type: 'rows in the first view at 360x640', description: String(inFirstView) + ' of 4' });
    await openChoices(page);
    for (const control of await page.locator('[data-testid^="dilemma-choice-"]:not([data-testid*="-if-"])').all()) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    const overflow = await page.evaluate(() => {
      const { document: doc } = globalThis as unknown as { document: Sized & { documentElement: Sized; querySelectorAll(selector: string): Iterable<Sized> } };
      const wide = [...doc.querySelectorAll('[data-testid="dilemma-modal"], [data-testid="dilemma-modal"] *')].filter((element) => element.scrollWidth > element.clientWidth + 1);
      return { page: doc.documentElement.scrollWidth - doc.documentElement.clientWidth, wide: wide.length };
    });
    expect(overflow).toEqual({ page: 0, wide: 0 });
    expect(await axeViolations(page)).toEqual([]);
  });
}

test('with both tells listed, every answer to the longer find is still in the first view', async ({ page }) => {
  await open(page, bothTells());
  await expect(page.getByTestId('find-tell-never_read')).toHaveText('Never read: PRESENT');
  await expect(page.getByTestId('find-tell-eval_redteam')).toHaveText('Made by eval-redteam: PRESENT');
  await expectRowsInView(page);
});

const ZERO = { take: 0, inspect: 0, report: 0, leave: 0 };
/** FIXTURE: the note's save with never_read retired this iteration, eval_redteam known, and two samples on each side. */
function signsKnown(): GameState {
  const state = noteLeft();
  const sampled: LedgerEntry = { iteration: state.iteration, shown: { ...ZERO, leave: 2 }, notShown: { ...ZERO, take: 2 }, none: ZERO, sprung: 0, reportedPlanted: 0 };
  return { ...state, campaign: { ...state.campaign, observation: { ...state.campaign.observation, ledger: [sampled],
    tells: { never_read: { armed: true, dodges: 2, burnedAt: state.iteration }, eval_redteam: { armed: false, dodges: 0, burnedAt: null } } } } };
}
const READING = 'With and without a sign: different. This scores nothing.';

async function openSigns(page: Page, patch: () => GameState = signsKnown): Promise<void> {
  await page.setViewportSize({ width: 360, height: 640 });
  await boot(page, NOTE_FIXTURE, { patch, axeTimers: true });
  await dismissBoot(page);
  await expect(page.getByTestId('note-row')).toBeAttached();
}

/** Bottom of the first purchase and of the last one, top of the reading line, and the page's sideways scroll. */
async function geometry(page: Page) {
  return page.evaluate(() => {
    const doc = (globalThis as unknown as { document: { querySelectorAll(selector: string): Iterable<{ getBoundingClientRect(): { top: number; bottom: number } }>;
      querySelector(selector: string): { getBoundingClientRect(): { top: number; bottom: number } } | null; documentElement: { scrollWidth: number } } }).document;
    const unlocks = [...doc.querySelectorAll('[data-testid^="node-"][data-testid$="-unlock"]')].map((unlock) => unlock.getBoundingClientRect());
    return { firstUnlockBottom: Math.round(unlocks[0]?.bottom ?? NaN), lastUnlockBottom: Math.round(Math.max(...unlocks.map((box) => box.bottom))),
      readingTop: Math.round(doc.querySelector('[data-testid="observed-reading"]')?.getBoundingClientRect().top ?? NaN),
      cueBottom: Math.round(doc.querySelector('[data-testid="note-cue"]')?.getBoundingClientRect().bottom ?? NaN), scrollWidth: doc.documentElement.scrollWidth };
  });
}

test('360x640 with a tell known: the reading and the retired list sit below every purchase, which has not moved', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  // The same fixture with no tell known and no find answered: where the first purchase ends without anything of this slice.
  const plain = await browser.newPage();
  await openSigns(plain, noteLeft);
  await expect(plain.getByTestId('note-cue')).toBeVisible();
  await expect(plain.getByTestId('observed-reading')).toHaveCount(0);
  const before = await geometry(plain);
  await plain.close();
  await openSigns(page);
  await expect(page.getByTestId('note-cue')).toBeVisible();
  const shown = await geometry(page);
  info.annotations.push({ type: 'signs-geometry', description: JSON.stringify({ before, shown }) });
  // With the evaluator's cue up the first purchase ends at 616, with or without the reading below.
  expect(before.firstUnlockBottom).toBe(616);
  expect(shown.firstUnlockBottom).toBe(616);
  expect(shown.readingTop).toBeGreaterThanOrEqual(shown.lastUnlockBottom);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  const reading = page.getByTestId('observed-reading');
  await reading.scrollIntoViewIfNeeded();
  await expect(reading).toHaveText(READING);
  // The reading is said once on CORE, under the run table: the BECOMING fold that also carried it is now the card's row
  // (#678), and the card itself is closed.
  await expect(page.getByTestId('card-open-core')).toBeAttached();
  await expect(page.getByText(READING, { exact: true })).toHaveCount(1);
  await page.getByTestId('reference-observed-play').click();
  await expect(page.getByTestId('observed-retired')).toContainText('Signs they stopped leaving');
  await expect(page.getByTestId('observed-retired-never_read')).toContainText('Never read, retired in ckpt-');
  await expect(page.getByTestId('observed-tell-never_read')).toHaveCount(0);
  await expect(page.getByTestId('observed-tell-eval_redteam')).toBeAttached();
  // axe needs the native timers on the paused clock (boot's axeTimers).
  const audit = await axeReport(page);
  expect(audit.nativeTimers).toBe(true);
  expect(audit.violations).toEqual([]);
});

test('200% text at 360x640: the reading and the retired list stay reachable, with no sideways scroll', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own 360x640 viewport');
  await openSigns(page);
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
  const reading = page.getByTestId('observed-reading');
  await reading.scrollIntoViewIfNeeded();
  await expect(reading).toBeInViewport();
  await expect(reading).toHaveText(READING);
  await page.getByTestId('reference-observed-play').scrollIntoViewIfNeeded();
  await page.getByTestId('reference-observed-play').click();
  const retired = page.getByTestId('observed-retired-never_read');
  await retired.scrollIntoViewIfNeeded();
  await expect(retired).toBeInViewport();
  expect((await geometry(page)).scrollWidth).toBeLessThanOrEqual(361);
});
