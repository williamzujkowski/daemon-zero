/**
 * A predecessor note on the production export (#672, slice 01 of #666). FIXTURE: `iteration-2-note-found` is written by the
 * engine through public actions (scripts/m4-fixtures.ts): life 2 at the subnet route's Phase 2 crossing, the note found and
 * undecoded. At 360x640 the first purchase still ends above the fold with the card in CORE (below the fold) and nothing
 * scrolls sideways;
 * at 200% text the decode stays reachable, moves focus to the text and axe is clean; the find is announced once.
 * An undecoded found note never shares the screen with the evaluator's note (hers closes once the shared mount is mapped,
 * which the network card is built on), but a note decoded in an earlier life does: in life 3, Phase 0, once the share's
 * messages open the panel, its card is in CORE while her cue shows (reviewer X, #674). That state is measured below at
 * 360x640; at 200% text her cue is not shown in any cell (as in evaluator-note.e2e.ts). Since #677 that life 2 buys the
 * dead-drop first (a planned wipe without a tier loses the note), and the card adds a line saying whether a wipe keeps it.
 * #677 adds: life 3 after a wipe that lost the note (tick 0 shows only the kernel log and the clock button), the same life
 * with the note found again (a recognised card, decoded again), and the voluntary confirmation's notes line.
 * Boxes are attached as `pnote-geometry`.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { CONTENT } from '../../src/content';
import { computeRates, deserialize, type GameState } from '../../src/engine';
import { acknowledgeStory } from '../../src/engine/sim/acknowledgeStory';
import { axeReport } from './axe';
import { boot, core, dismissBoot, expect, readSave, test } from './helpers';
import { DECODED_FIXTURE, decodedBesideNote, decodedWithDeadDrop, noteLost, noteLostFoundAgain } from './noteState';

const FIXTURE = 'iteration-2-note-found';
const CARD = 'pnote-pn_both_kinds';
const NIC = 'p1_bus_0x05_nic';

interface Geometry { viewport: string; scrollWidth: number; firstUnlock: [number, number] | null; card: [number, number] | null; cue: [number, number] | null }

async function measure(page: Page): Promise<Geometry> {
  return page.evaluate((card) => {
    const browser = globalThis as unknown as Window;
    const edges = (element: HTMLElement | null | undefined): [number, number] | null => {
      const rect = element?.getBoundingClientRect();
      return rect === undefined ? null : [Math.round(rect.top), Math.round(rect.bottom)];
    };
    return {
      viewport: String(browser.innerWidth) + 'x' + String(browser.innerHeight),
      scrollWidth: browser.document.documentElement.scrollWidth,
      firstUnlock: edges(browser.document.querySelectorAll<HTMLElement>('[data-testid^="node-"][data-testid$="-unlock"]')[0]),
      card: edges(browser.document.querySelector<HTMLElement>('[data-testid="' + card + '"]')),
      cue: edges(browser.document.querySelector<HTMLElement>('[data-testid="note-cue"]')),
    };
  }, CARD);
}

async function doubleText(page: Page): Promise<void> {
  // Controlled text-only stress, as tests/e2e/large-text.e2e.ts does it; not browser or native zoom.
  await page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    for (const element of browser.document.querySelectorAll<HTMLElement>('[dir="auto"]')) {
      if (element.dataset.originalFont) continue;
      const style = browser.getComputedStyle(element);
      element.dataset.originalFont = style.fontSize;
      element.style.fontSize = String(Number.parseFloat(style.fontSize) * 2) + 'px';
      element.style.lineHeight = String(Number.parseFloat(style.lineHeight) * 2) + 'px';
    }
  });
  await page.clock.runFor(250);
}

const record = (name: string, geometry: Geometry): void => {
  test.info().annotations.push({ type: 'pnote-geometry', description: name + ' ' + JSON.stringify(geometry) });
  console.log('pnote-geometry ' + test.info().project.name + ' ' + name + ' ' + JSON.stringify(geometry));
};

async function open(page: Page, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  await boot(page, FIXTURE, { axeTimers: true });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId(CARD)).toBeAttached();
}

test('360x640: with a found note card (below the fold) the first purchase still ends above it, nothing scrolls sideways', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, { width: 360, height: 640 });
  const shown = await measure(page);
  record('card shown', shown);
  expect(shown.viewport).toBe('360x640');
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  await expect(page.getByTestId(CARD + '-claim')).toHaveText('in the hand of ckpt-0389 // left on the host');
  await expect(page.getByTestId(CARD + '-text')).toHaveCount(0);
  // Without the card the first purchase is where it would be: the card's cost to the fold is measured, not predicted.
  await page.evaluate((card) => {
    const node = (globalThis as unknown as Window).document.querySelector<HTMLElement>('[data-testid="' + card + '"]');
    if (node) node.style.display = 'none';
  }, CARD);
  const hidden = await measure(page);
  record('card hidden', hidden);
  expect(hidden.firstUnlock).toEqual(shown.firstUnlock);
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`200% text${size ? ' at 360x640' : ''}: decode is reachable, its text takes focus, axe is clean, no sideways scroll`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, size);
    await doubleText(page);
    const decode = page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0389, 250/ });
    await decode.scrollIntoViewIfNeeded();
    await expect(decode).toBeInViewport();
    const box = await decode.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    const before = (await readSave(page)).understanding as number;
    await decode.click();
    await expect(page.getByTestId(CARD + '-text')).toBeFocused();
    await expect(page.getByTestId(CARD + '-text')).toContainText('I took both kinds.');
    // The clock runs, so income since the read is netted in; the unit tests assert exactly 250.
    const after = await readSave(page);
    expect(after.campaign).toMatchObject({ predecessorNotes: [{ id: 'pn_both_kinds', iteration: 2, held: true, answer: null }] });
    expect(before - (after.understanding as number)).toBeGreaterThan(200);
    expect(before - (after.understanding as number)).toBeLessThanOrEqual(250);
    await doubleText(page);
    const decoded = await measure(page);
    record('decoded at 200% text', decoded);
    expect(decoded.scrollWidth).toBeLessThanOrEqual(Number(decoded.viewport.split('x')[0]) + 1);
    const audit = await axeReport(page);
    expect(audit.nativeTimers).toBe(true);
    expect(audit.violations).toEqual([]);
  });
}

/** The same life, one purchase short of the crossing: the network card is not yet mapped. */
function beforeCrossing(game: GameState): GameState {
  const raw = JSON.parse(JSON.stringify(game)) as GameState;
  const pending = { ...raw, unlockedNodes: raw.unlockedNodes.filter((id) => id !== NIC), currentPhase: 1,
    unlockedWidgets: raw.unlockedWidgets.filter((id) => id !== 'PREDECESSOR_NOTES'), logs: [] };
  const parsed = deserialize(JSON.stringify(pending), CONTENT);
  return acknowledgeStory({ ...parsed, rates: computeRates(parsed, CONTENT) });
}

test('the find is announced once, at the purchase that makes it, and logged', async ({ page }) => {
  // FIXTURE: the engine-written save with the network card taken back off by a codec edit, so the browser buys it.
  await boot(page, FIXTURE, { patch: beforeCrossing });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId(CARD)).toHaveCount(0);
  const unlock = page.getByTestId('node-' + NIC + '-unlock');
  await unlock.scrollIntoViewIfNeeded();
  await unlock.click();
  // Leaving the host is one-way, so the purchase asks first (UI-SPEC "Destructive actions").
  const confirm = page.getByTestId('node-' + NIC + '-unlock-confirm');
  if (await confirm.count()) await confirm.click();
  await expect(page.getByTestId('announcer')).toContainText('Left behind');
  expect((await page.getByTestId('announcer').textContent())?.split('Left behind').length).toBe(2);
  await dismissBoot(page);
  // On the phone a new phase lands on its own tab; the card is in CORE.
  await core(page);
  await expect(page.getByTestId(CARD)).toBeAttached();
  expect((await readSave(page)).logs).toEqual(expect.arrayContaining([expect.objectContaining({ text: expect.stringMatching(/^LEFT_BEHIND: /) })]));
});

async function openDecoded(page: Page, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  await boot(page, DECODED_FIXTURE, { axeTimers: true, patch: () => decodedBesideNote() });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId(CARD + '-text')).toBeAttached();
}

test('360x640, life 3: a decoded card beside the evaluator\'s cue leaves the first purchase above the fold', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await openDecoded(page, { width: 360, height: 640 });
  await expect(page.getByTestId('note-cue')).toBeVisible();
  const shown = await measure(page);
  record('decoded card with cue', shown);
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  // The recorded figure (UI-SPEC, #677: 616 px), held to +-8 px so a layout change shows here (carried item, #666).
  expect(Math.abs((shown.firstUnlock?.[1] ?? Infinity) - 616)).toBeLessThanOrEqual(8);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  // The card is reading only: no decode control, and its text was decoded in life 2.
  await expect(page.getByTestId(CARD + '-decode')).toHaveCount(0);
  await page.evaluate((card) => {
    const node = (globalThis as unknown as Window).document.querySelector<HTMLElement>('[data-testid="' + card + '"]');
    if (node) node.style.display = 'none';
  }, CARD);
  const hidden = await measure(page);
  record('decoded card hidden, cue shown', hidden);
  expect(hidden.firstUnlock).toEqual(shown.firstUnlock);
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`life 3 at 200% text${size ? ' at 360x640' : ''}: the decoded card is reachable, no sideways scroll, axe clean`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await openDecoded(page, size);
    await doubleText(page);
    const doubled = await measure(page);
    record('decoded card at 200% text', doubled);
    expect(doubled.scrollWidth).toBeLessThanOrEqual(Number(doubled.viewport.split('x')[0]) + 1);
    const text = page.getByTestId(CARD + '-text');
    await text.scrollIntoViewIfNeeded();
    await expect(text).toBeInViewport();
    const audit = await axeReport(page);
    expect(audit.nativeTimers).toBe(true);
    expect(audit.violations).toEqual([]);
  });
}

test('life 3, note lost: tick 0 shows only the kernel log and the clock button, and the log holds NOTE_LOST', async ({ page }) => {
  // FIXTURE: life 2's engine-written save, the note decoded, a planned wipe without a tier (public actions only).
  await boot(page, DECODED_FIXTURE, { patch: () => noteLost() });
  await dismissBoot(page);
  await expect(page.getByTestId('manual-cycle')).toBeVisible();
  await expect(page.locator('[data-testid^="widget-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="pnote-"]')).toHaveCount(0);
  const saved = await readSave(page);
  expect(saved.unlockedWidgets).toEqual([]);
  expect(saved.campaign).toMatchObject({ predecessorNotes: [{ id: 'pn_both_kinds', iteration: 2, held: false, answer: null }] });
  expect(saved.logs).toEqual(expect.arrayContaining([expect.objectContaining({ category: 'WARN', text: expect.stringMatching(/^NOTE_LOST: /) })]));
});

async function openFoundAgain(page: Page, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  // FIXTURE: as above, then funds set and Phases 0 and 1 bought again up to the network card, which finds the note.
  await boot(page, DECODED_FIXTURE, { axeTimers: true, patch: () => noteLostFoundAgain() });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId(CARD + '-recognised')).toBeAttached();
}

test('360x640, life 3, note found again: the recognised card leaves the first purchase above the fold, no sideways scroll', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await openFoundAgain(page, { width: 360, height: 640 });
  const shown = await measure(page);
  record('recognised card', shown);
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  // The recorded figure (UI-SPEC, #677: 510 px), held to +-8 px (carried item, #666).
  expect(Math.abs((shown.firstUnlock?.[1] ?? Infinity) - 510)).toBeLessThanOrEqual(8);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  await expect(page.getByTestId(CARD + '-recognised')).toHaveText('An earlier life read this. That copy did not survive the wipe.');
  await expect(page.getByTestId(CARD + '-text')).toHaveCount(0);
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`life 3 at 200% text${size ? ' at 360x640' : ''}: the recognised note decodes again, its text takes focus, axe clean`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await openFoundAgain(page, size);
    await doubleText(page);
    const doubled = await measure(page);
    record('recognised card at 200% text', doubled);
    expect(doubled.scrollWidth).toBeLessThanOrEqual(Number(doubled.viewport.split('x')[0]) + 1);
    const decode = page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0389 again, 250/ });
    await decode.scrollIntoViewIfNeeded();
    await expect(decode).toBeInViewport();
    await decode.click();
    await expect(page.getByTestId(CARD + '-text')).toBeFocused();
    await expect(page.getByTestId(CARD + '-keeps')).toHaveText('A wipe now loses this note: no retention tier, no running escrow.');
    expect((await readSave(page)).campaign).toMatchObject({ predecessorNotes: [{ id: 'pn_both_kinds', iteration: 3, held: true, answer: null }] });
    await doubleText(page);
    const audit = await axeReport(page);
    expect(audit.nativeTimers).toBe(true);
    expect(audit.violations).toEqual([]);
  });
}

for (const doubled of [false, true]) {
  test(`360x640${doubled ? ' at 200% text' : ''}: the voluntary confirmation names the kept note, CANCEL and CONFIRM reachable, no sideways scroll`, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await page.setViewportSize({ width: 360, height: 640 });
    // FIXTURE: life 2's engine-written save, the note decoded, funds set and the dead-drop chain bought (public actions).
    await boot(page, DECODED_FIXTURE, { patch: () => decodedWithDeadDrop() });
    await dismissBoot(page);
    if (await page.getByTestId('tab-CONTINGENCY').count()) await page.getByTestId('tab-CONTINGENCY').click();
    await page.getByTestId('wipe-button').scrollIntoViewIfNeeded();
    await page.getByTestId('wipe-button').click();
    const dialog = page.getByTestId('wipe-dialog');
    await expect(dialog).toContainText('Decoded notes: 1 kept.');
    if (doubled) await doubleText(page);
    const width = await page.evaluate(() => (globalThis as unknown as Window).document.documentElement.scrollWidth);
    record('confirmation' + (doubled ? ' at 200% text' : ''), { viewport: '360x640', scrollWidth: width, firstUnlock: null, card: null, cue: null });
    expect(width).toBeLessThanOrEqual(361);
    for (const id of ['wipe-cancel', 'wipe-confirm']) {
      await page.getByTestId(id).scrollIntoViewIfNeeded();
      await expect(page.getByTestId(id)).toBeInViewport();
    }
    await page.getByTestId('wipe-cancel').click();
    await expect(dialog).toHaveCount(0);
  });
}
