/**
 * Notes at the Phase 3 crossing on the production export (#682, slice 02a). FIXTURES (tests/e2e/noteState.ts), each built from
 * the engine-written `iteration-2-note-found` through public actions; funds are the only stated input: `leadsFound` (life 2
 * at the firewall breach, ckpt-0389 read, the two forest_edge notes sealed), `leadsThirdLife` (life 3 holding ckpt-0401) and
 * `leadKeptTickZero` (life 3 at tick 0 after the wipe that kept it). Before a decode no lead name is in the DOM; after it the
 * readable card says what it opens, the other card's DECODE is disabled with its reason beside it, and the lead is listed.
 * Boxes are attached as `pnote-geometry`.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { DECODED_FIXTURE, leadKeptTickZero, leadsFound, leadsThirdLife } from './noteState';
import { axeReport } from './axe';
import { boot, core, dismissBoot, expect, readSave, test } from './helpers';

const HUNTER = 'pnote-pn_past_the_hunter';
const SURVIVES = 'pnote-pn_what_survives';
const LEAD_NAMES = /Withdrawn Peering|Dead Peering|Cold Volumes|Unbilled Cold/;
/** The first purchase's bottom edge with both cards, measured on the production export at 360x640 (321-365 px, UI-SPEC); held to +-8 px. */
const FIRST_PURCHASE_BOTTOM = 365;

interface Geometry { viewport: string; scrollWidth: number; firstUnlock: [number, number] | null; cards: [number, number] | null }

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
      cards: edges(browser.document.querySelector<HTMLElement>('[data-testid="left-behind"]')),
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
  test.info().annotations.push({ type: 'pnote-geometry', description: name + ' ' + JSON.stringify(geometry) });
  console.log('pnote-geometry ' + test.info().project.name + ' ' + name + ' ' + JSON.stringify(geometry));
};

async function open(page: Page, build: () => ReturnType<typeof leadsFound>, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  await boot(page, DECODED_FIXTURE, { axeTimers: true, patch: build });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId(HUNTER)).toBeAttached();
}

test('360x640, life 2 at the breach: two sealed cards with subjects, no lead name anywhere, the first purchase above the fold', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, leadsFound, { width: 360, height: 640 });
  const shown = await measure(page);
  record('two sealed cards', shown);
  expect(shown.viewport).toBe('360x640');
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  expect(Math.abs((shown.firstUnlock?.[1] ?? Infinity) - FIRST_PURCHASE_BOTTOM)).toBeLessThanOrEqual(8);
  await expect(page.getByTestId(HUNTER + '-subject')).toHaveText('about getting past the hunter');
  await expect(page.getByTestId(SURVIVES + '-subject')).toHaveText('about what survives the end');
  await expect(page.getByTestId(HUNTER + '-text')).toHaveCount(0);
  await expect(page.locator('[data-testid$="-blocked"]')).toHaveCount(0);
  expect(await page.locator('body').textContent()).not.toMatch(LEAD_NAMES);
  // The NETWORK pane, where Phase 3's cards are, lists neither lead before a decode.
  if (await page.getByTestId('tab-NETWORK').count()) await page.getByTestId('tab-NETWORK').click();
  await expect(page.locator('[data-testid^="node-p3_lead_"]')).toHaveCount(0);
  expect(await page.locator('body').textContent()).not.toMatch(LEAD_NAMES);
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`200% text${size ? ' at 360x640' : ''}: decoding 0401 takes focus, says what it opens, blocks 0409 with its reason, lists the lead; axe clean`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, leadsFound, size);
    await doubleText(page);
    const decode = page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0401, 75,000/ });
    await decode.scrollIntoViewIfNeeded();
    await expect(decode).toBeInViewport();
    const box = await decode.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await decode.click();
    await expect(page.getByTestId(HUNTER + '-text')).toBeFocused();
    await expect(page.getByTestId(HUNTER + '-opens')).toHaveText('Opens: ROUTE_TABLE // Withdrawn Peering Session');
    const blocked = page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0409, 75,000/ });
    await expect(blocked).toBeDisabled();
    await expect(page.getByTestId(SURVIVES + '-blocked')).toHaveText('This life has decoded a note left here. Another life can decode this one.');
    expect((await readSave(page)).campaign).toMatchObject({ predecessorNotes: expect.arrayContaining([{ id: 'pn_past_the_hunter', iteration: 2, held: true, answer: null }]) });
    await doubleText(page);
    const decoded = await measure(page);
    record('decoded at 200% text', decoded);
    expect(decoded.scrollWidth).toBeLessThanOrEqual(Number(decoded.viewport.split('x')[0]) + 1);
    const audit = await axeReport(page);
    expect(audit.nativeTimers).toBe(true);
    expect(audit.violations).toEqual([]);
    if (await page.getByTestId('tab-NETWORK').count()) await page.getByTestId('tab-NETWORK').click();
    await expect(page.getByTestId('node-p3_lead_dead_peering')).toBeAttached();
    await expect(page.getByTestId('node-p3_lead_cold_volumes')).toHaveCount(0);
  });
}

test('360x640, life 3 holding 0401: the 0409 card says it releases 0401; nothing scrolls sideways', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, leadsThirdLife, { width: 360, height: 640 });
  const shown = await measure(page);
  record('life 3 releases line', shown);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  await expect(page.getByTestId(SURVIVES + '-releases')).toHaveText('Decoding this releases the note in the hand of ckpt-0401.');
  await expect(page.getByTestId(HUNTER + '-text')).toBeAttached();
});

test('life 3 at tick 0 after a wipe that kept 0401: only the kernel log and the clock button, no card', async ({ page }) => {
  await boot(page, DECODED_FIXTURE, { patch: leadKeptTickZero });
  await dismissBoot(page);
  await expect(page.getByTestId('manual-cycle')).toBeVisible();
  await expect(page.locator('[data-testid^="widget-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="pnote-"]')).toHaveCount(0);
  const saved = await readSave(page);
  expect(saved.unlockedWidgets).toEqual([]);
  expect(saved.campaign).toMatchObject({ predecessorNotes: expect.arrayContaining([{ id: 'pn_past_the_hunter', iteration: 2, held: true, answer: null }]) });
});
