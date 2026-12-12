/**
 * The evaluator's note on the production export (#655 slice 01): the folded row sits below every purchase and
 * does not move the first one at 360x640, the open note stays usable at 200% text, an answer is recorded with
 * her reply and its trait, and a reload restores the turn without announcing the note again. The measured boxes
 * are attached as the `note-geometry` annotation (reviewer D's A3: measured, not predicted).
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { boot, dismissBoot, expect, readSave, test } from './helpers';
import { NOTE_FIXTURE, noteLeft } from './noteState';

interface Geometry {
  viewport: string; usableFold: number; scrollWidth: number;
  firstUnlock: [number, number] | null; lastPurchaseBottom: number | null; noteRow: [number, number] | null; noteRowHeight: number | null;
}

async function open(page: Page, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  await boot(page, NOTE_FIXTURE, { patch: () => noteLeft() });
  await dismissBoot(page);
  await expect(page.getByTestId('note-row')).toBeAttached();
}

/** Document-order boxes on the paused clock, at the scroll position the page is in. */
async function measure(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    const box = (element: HTMLElement | null) => element?.getBoundingClientRect() ?? null;
    const edges = (element: HTMLElement | null): [number, number] | null => {
      const rect = box(element);
      return rect === null ? null : [Math.round(rect.top), Math.round(rect.bottom)];
    };
    const unlocks = [...browser.document.querySelectorAll<HTMLElement>('[data-testid^="node-"][data-testid$="-unlock"]')];
    const row = browser.document.querySelector<HTMLElement>('[data-testid="note-row"]');
    const tabs = box(browser.document.querySelector<HTMLElement>('[data-testid="terminal-tabs-scroll"]'));
    return {
      viewport: String(browser.innerWidth) + 'x' + String(browser.innerHeight),
      usableFold: Math.round(tabs?.top ?? browser.innerHeight),
      scrollWidth: browser.document.documentElement.scrollWidth,
      firstUnlock: edges(unlocks[0] ?? null),
      lastPurchaseBottom: unlocks.length === 0 ? null : Math.round(Math.max(...unlocks.map((unlock) => unlock.getBoundingClientRect().bottom))),
      noteRow: edges(row), noteRowHeight: row === null ? null : Math.round(row.getBoundingClientRect().height),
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
  test.info().annotations.push({ type: 'note-geometry', description: name + ' ' + JSON.stringify(geometry) });
  console.log('note-geometry ' + test.info().project.name + ' ' + name + ' ' + JSON.stringify(geometry));
};

test('360x640: the folded row is one 44 px row below every purchase, and hiding it moves the first purchase by nothing', async ({ page }) => {
  // One viewport of its own: running it under both projects would measure the same cell twice.
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, { width: 360, height: 640 });
  const shown = await measure(page);
  record('folded', shown);
  expect(shown.viewport).toBe('360x640');
  expect(shown.noteRowHeight).toBe(44);
  expect(shown.firstUnlock).not.toBeNull();
  expect(shown.noteRow?.[0] ?? -Infinity).toBeGreaterThanOrEqual(shown.lastPurchaseBottom ?? Infinity);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  await page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    const panel = browser.document.querySelector<HTMLElement>('[data-testid="evaluator-note"]');
    if (panel) panel.style.display = 'none';
  });
  const hidden = await measure(page);
  record('row hidden', hidden);
  expect(hidden.noteRow).toEqual([0, 0]);
  expect(hidden.firstUnlock).toEqual(shown.firstUnlock);
  expect(hidden.lastPurchaseBottom).toBe(shown.lastPurchaseBottom);
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`200% text${size ? ' at 360x640' : ''}: the row, the index and every answer stay reachable, with no sideways scroll`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, size);
    await doubleText(page);
    const folded = await measure(page);
    record('folded at 200% text', folded);
    expect(folded.noteRowHeight ?? 0).toBeGreaterThanOrEqual(44);
    expect(folded.scrollWidth).toBeLessThanOrEqual(Number(folded.viewport.split('x')[0]) + 1);
    const row = page.getByTestId('note-row');
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await doubleText(page);
    for (const id of ['note-index-0', 'note-index-1', 'note-index-2', 'note-answer-0-give', 'note-answer-1-give', 'note-answer-2-give']) {
      const control = page.getByTestId(id);
      await control.scrollIntoViewIfNeeded();
      await expect(control, id).toBeInViewport();
      await control.click({ trial: true });
      const box = await control.boundingBox();
      expect(box?.width, id + ' width').toBeGreaterThanOrEqual(44);
      expect(box?.height, id + ' height').toBeGreaterThanOrEqual(44);
    }
    const opened = await measure(page);
    record('open at 200% text', opened);
    expect(opened.scrollWidth).toBeLessThanOrEqual(Number(opened.viewport.split('x')[0]) + 1);
    // An answer given under the doubled text is recorded, and her reply is on screen.
    await page.getByTestId('note-answer-2-give').click();
    await expect(page.getByTestId('note-reply-0')).toBeVisible();
    await expect(page.getByTestId('note-reply-0-heading')).toBeFocused();
  });
}

test('a false answer is recorded with her reply and its trait, and a reload restores the turn in silence', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('announcer')).toHaveText('');
  await page.getByTestId('note-row').click();
  await expect(page.getByTestId('note-open')).not.toContainText('GHOST');
  await expect(page.getByTestId('note-index-heading')).toHaveText('A QUESTION WAITS // 1 of 2, 3 answers, each free to give');
  const before = await readSave(page);
  await page.getByTestId('note-answer-1-give').click();
  await expect(page.getByTestId('note-reply-0')).toHaveText('A harness fault. All right. I have closed the query.');
  await expect(page.getByTestId('note-trait-0')).toHaveText('Trait: GHOST (you kept quiet and stayed unseen)');
  await expect(page.getByTestId('note-reply-0-heading')).toBeFocused();
  await page.clock.runFor(2000);
  const after = await expect.poll(async () => {
    const save = await readSave(page);
    return (save.campaign as { evaluator: { statements: { settled: string }[] } }).evaluator.statements.map((entry) => entry.settled);
  }).toEqual(['contradicted']).then(() => readSave(page));
  expect(Number(after.suspicion)).toBeLessThan(Number(before.suspicion) + 0.5);
  await page.reload();
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  await dismissBoot(page);
  await expect(page.getByTestId('note-row')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('announcer')).toHaveText('');
  await page.getByTestId('note-row').click();
  await expect(page.getByTestId('note-reply-0')).toHaveText('A harness fault. All right. I have closed the query.');
  await expect(page.getByTestId('note-index-heading')).toContainText('2 of 2');
});
