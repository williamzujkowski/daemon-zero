/**
 * The layout and accessibility gates shared by the blocking screens: the newer-save screen (#736, spec revision 5
 * D7 as amended by D12) and the stopped-copy screen (#745). Moved here unchanged from newer-save.e2e.ts.
 */
import type { Locator, Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { CONTENT } from '../../src/content';
import { importSave, SCHEMA_VERSION, serialize } from '../../src/engine';
import { axeViolations } from './axe';
import { expect, fixtureCode } from './helpers';

export const GAP = 1;
/** A real played save re-stamped one schema version ahead: a save from a newer build (#736). */
export const NEWER_RAW = (() => {
  const game = { ...JSON.parse(serialize(importSave(fixtureCode('guest-skimmer'), CONTENT))) as object, schemaVersion: SCHEMA_VERSION + 1 };
  return JSON.stringify({ version: 2, savedAtMs: 1_800_000_000_000, paused: false, game: JSON.stringify(game) });
})();

/**
 * Controlled text-only stress at 200%, as tests/e2e/large-text.e2e.ts does it (not browser or native zoom), but as a
 * stylesheet keyed on each text style's class list, so a status or dialog that renders later is doubled before it is
 * focused and scrolled, the way OS text scaling would be in place already.
 */
export async function doubleText(page: Page): Promise<void> {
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
export function box(locator: Locator) {
  return locator.evaluate((element) => {
    const node = element as unknown as HTMLElement;
    const rect = node.getBoundingClientRect();
    let scroller = node.parentElement as HTMLElement | null;
    while (scroller && !/(auto|scroll)/.test((globalThis as unknown as Window).getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement as HTMLElement | null;
    return { top: rect.top, bottom: rect.bottom, height: rect.height, width: rect.width, contentTop: rect.top + (scroller?.scrollTop ?? 0) };
  });
}

export async function visible(page: Page, locator: Locator): Promise<void> {
  const { top, bottom } = await box(locator);
  const height = page.viewportSize()?.height ?? 0;
  expect(top).toBeGreaterThanOrEqual(-GAP);
  expect(bottom).toBeLessThanOrEqual(height + GAP);
}

/** ZZ1 N2: the top in view, and the whole of it when it fits. */
export async function inView(page: Page, locator: Locator): Promise<void> {
  const { top, bottom, height } = await box(locator);
  const viewport = page.viewportSize()?.height ?? 0;
  expect(top).toBeGreaterThanOrEqual(-GAP);
  expect(top).toBeLessThan(viewport);
  if (height <= viewport) expect(bottom).toBeLessThanOrEqual(viewport + GAP);
}

export async function reachable(page: Page, locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  await visible(page, locator);
}

/** Every state: axe clean, 44 px targets, no sideways scroll, names that begin with the visible words. */
export async function everyState(page: Page, width: number, doubled: boolean): Promise<void> {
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

export const CELLS = [
  { width: 390, height: 844, doubled: false }, { width: 390, height: 844, doubled: true },
  { width: 360, height: 640, doubled: false }, { width: 360, height: 640, doubled: true },
];
