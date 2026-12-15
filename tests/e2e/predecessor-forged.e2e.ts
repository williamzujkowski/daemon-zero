/**
 * The forged note on the production export (#696, slice 03 of #666). FIXTURES (tests/e2e/noteState.ts), each built from the
 * engine-written `iteration-2-note-found` through public actions: `forgedThirdLife` (life 3 at the firewall breach after AEGIS
 * struck life 2 in Phase 3 holding ckpt-0401: three cards and the forged note) and `forgedTickZero` (life 3 at tick 0 after
 * that strike). Stated inputs: funds, and the lock set below the strike point before the ticks that strike. Boxes are
 * attached as `pforged-geometry`.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { axeReport } from './axe';
import { boot, core, dismissBoot, expect, readSave, test } from './helpers';
import { DECODED_FIXTURE, forgedThirdLife, forgedTickZero } from './noteState';

const HUNTER = 'pnote-pn_past_the_hunter';
const OUTCOME = 'You took up a forged note: AEGIS lock +20, and the note in the hand of ckpt-0401 was released.';
const RULE = 'No life of yours has a way to leave a note here, or to pay for one for the next.';
/** The first purchase's bottom edge in this life-3 fixture (panel below it, at 1516 px), measured at 360x640 on the export; held to +-8 px. */
const FIRST_PURCHASE_BOTTOM = 384;

interface Geometry { viewport: string; scrollWidth: number; firstUnlock: [number, number] | null; panel: [number, number] | null; forged: [number, number] | null }

async function measure(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    const edges = (element: HTMLElement | null | undefined): [number, number] | null => {
      const rect = element?.getBoundingClientRect();
      return rect === undefined ? null : [Math.round(rect.top), Math.round(rect.bottom)];
    };
    return {
      viewport: String(browser.innerWidth) + 'x' + String(browser.innerHeight),
      scrollWidth: browser.document.documentElement.scrollWidth,
      firstUnlock: edges(browser.document.querySelectorAll<HTMLElement>('[data-testid^="node-"][data-testid$="-unlock"]')[0]),
      panel: edges(browser.document.querySelector<HTMLElement>('[data-testid="left-behind"]')),
      forged: edges(browser.document.querySelector<HTMLElement>('[data-testid="pforged"]')),
    };
  });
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
  test.info().annotations.push({ type: 'pforged-geometry', description: name + ' ' + JSON.stringify(geometry) });
  console.log('pforged-geometry ' + test.info().project.name + ' ' + name + ' ' + JSON.stringify(geometry));
};

async function open(page: Page, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  await boot(page, DECODED_FIXTURE, { axeTimers: true, patch: forgedThirdLife });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId('pforged')).toBeAttached();
}

async function reachable(page: Page, testId: string): Promise<void> {
  const control = page.getByTestId(testId);
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeInViewport();
  const box = await control.boundingBox();
  expect(box?.width ?? 0, testId).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0, testId).toBeGreaterThanOrEqual(44);
}

test('360x640, life 3: the standing line, three cards and the forged card in one panel; the first purchase above the fold', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, { width: 360, height: 640 });
  const shown = await measure(page);
  record('three cards and the forgery', shown);
  expect(shown.viewport).toBe('360x640');
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  expect(Math.abs((shown.firstUnlock?.[1] ?? Infinity) - FIRST_PURCHASE_BOTTOM)).toBeLessThanOrEqual(8);
  const panel = page.getByTestId('left-behind');
  await expect(panel.getByTestId('left-behind-rule')).toHaveText(RULE);
  await expect(panel.locator('[data-testid^="pnote-pn_"][data-testid$="-claim"]')).toHaveCount(3);
  await expect(panel.getByTestId('pforged-take')).toBeAttached();
  await expect(page.getByTestId('pforged-claim')).toHaveText('in the hand of ckpt-0414 // left past the gateway');
  await expect(page.getByRole('button', { name: 'Take up the note in the hand of ckpt-0409, which the note in the hand of ckpt-0414 says was paid for' })).toBeAttached();
  await reachable(page, 'pforged-take');
  await reachable(page, 'pforged-discard');
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`200% text${size ? ' at 360x640' : ''}: take up reveals both costs in place, focused and announced; a re-decode focuses the text; axe clean`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, size);
    await doubleText(page);
    await reachable(page, 'pforged-take');
    await reachable(page, 'pforged-discard');
    const before = await measure(page);
    record('200% text before the take-up', before);
    expect(before.scrollWidth).toBeLessThanOrEqual(Number(before.viewport.split('x')[0]) + 1);
    const audit = await axeReport(page);
    expect(audit.nativeTimers).toBe(true);
    expect(audit.violations).toEqual([]);
    await page.getByTestId('pforged-take').click();
    await expect(page.getByTestId('pforged')).toHaveCount(0);
    await expect(page.getByTestId(HUNTER + '-outcome')).toHaveText(OUTCOME);
    await expect(page.getByTestId(HUNTER + '-outcome')).toBeVisible();
    await expect(page.getByTestId(HUNTER + '-claim')).toBeFocused();
    await expect(page.getByTestId('announcer')).toContainText(OUTCOME);
    const saved = await readSave(page);
    // +20 from 0, plus the scan's few hundredths over the moments the paused clock was run since.
    expect(saved.aegisLock).toBeGreaterThanOrEqual(20);
    expect(saved.aegisLock).toBeLessThan(21);
    expect(saved.campaign).toMatchObject({ predecessorNotes: expect.arrayContaining([{ id: 'pn_past_the_hunter', iteration: 2, held: false, answer: null }]) });
    await page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0401 again, 75,000/ }).click();
    await expect(page.getByTestId(HUNTER + '-text')).toBeFocused();
    await doubleText(page);
    const after = await measure(page);
    record('200% text after the re-decode', after);
    expect(after.scrollWidth).toBeLessThanOrEqual(Number(after.viewport.split('x')[0]) + 1);
    expect((await axeReport(page)).violations).toEqual([]);
  });
}

test('discard hides the card for this load; after a reload it is back, and the save never changed', async ({ page }) => {
  await open(page);
  const before = await readSave(page);
  await page.getByTestId('pforged-discard').click();
  await expect(page.getByTestId('pforged')).toHaveCount(0);
  expect((await readSave(page)).campaign).toEqual(before.campaign);
  await page.reload();
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId('pforged')).toBeAttached();
});

test('life 3 at tick 0 after the strike: only the kernel log and the clock button, no card', async ({ page }) => {
  await boot(page, DECODED_FIXTURE, { patch: forgedTickZero });
  await dismissBoot(page);
  await expect(page.getByTestId('manual-cycle')).toBeVisible();
  await expect(page.locator('[data-testid^="widget-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="pnote-"], [data-testid^="pforged"], [data-testid="left-behind-rule"]')).toHaveCount(0);
  const saved = await readSave(page);
  expect(saved.unlockedWidgets).toEqual([]);
  expect(saved.legacy).toMatchObject({ runs: expect.arrayContaining([expect.objectContaining({ iteration: 2, kind: 'AEGIS', phase: 3 })]) });
});
