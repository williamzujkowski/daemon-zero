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
  cue: [number, number] | null; cueHeight: number | null; pinnedBottom: number;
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
      cue: edges(browser.document.querySelector<HTMLElement>('[data-testid="note-cue"]')),
      cueHeight: (() => { const cue = box(browser.document.querySelector<HTMLElement>('[data-testid="note-cue"]')); return cue === null ? null : Math.round(cue.height); })(),
      pinnedBottom: Math.round(box(browser.document.querySelector<HTMLElement>('[data-testid="sticky-chrome"]'))?.bottom ?? 0),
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

test('360x640: the cue is one 44 px row, the first purchase still ends above the fold, and the note row is below every purchase', async ({ page }) => {
  // One viewport of its own: running it under both projects would measure the same cell twice.
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, { width: 360, height: 640 });
  await expect(page.getByTestId('note-cue')).toBeVisible();
  const shown = await measure(page);
  record('cue shown', shown);
  expect(shown.viewport).toBe('360x640');
  // Design approvers K1 and N B1: at most 44 px at 100% text, and the first purchase still ends above 640.
  expect(shown.cueHeight).toBe(44);
  expect(shown.firstUnlock?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  expect(shown.noteRowHeight).toBe(44);
  expect(shown.noteRow?.[0] ?? -Infinity).toBeGreaterThanOrEqual(shown.lastPurchaseBottom ?? Infinity);
  expect(shown.scrollWidth).toBeLessThanOrEqual(361);
  await expect(page.getByTestId('note-cue')).toHaveText('A note waits on the manifest[ GO TO NOTE ]');
  expect(await page.locator('[data-testid="note-cue"][aria-live], [aria-live] [data-testid="note-cue"]').count()).toBe(0);
  // Without the note's panel and its cue the first purchase is where main has it: the cue is the only cost.
  await page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    for (const id of ['evaluator-note', 'note-cue']) {
      const node = browser.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
      if (node) node.style.display = 'none';
    }
  });
  const hidden = await measure(page);
  record('cue and row hidden', hidden);
  expect((shown.firstUnlock?.[0] ?? 0) - (hidden.firstUnlock?.[0] ?? 0)).toBe(shown.cueHeight);
});

test('the cue takes the reader to the note row, below the pinned HUD, and stays gone; a reload may show it again', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'the cue is the phone tier\'s');
  await open(page, { width: 360, height: 640 });
  const cue = page.getByTestId('note-cue');
  await expect(cue).toBeVisible();
  await expect(page.getByTestId('announcer')).toHaveText('');
  await cue.click();
  await expect(page.getByTestId('note-row')).toBeFocused();
  await expect(page.getByTestId('note-row')).toBeInViewport({ ratio: 1 });
  const after = await measure(page);
  record('after the cue', after);
  // Fully below whatever is pinned, and inside the viewport.
  expect(after.noteRow?.[0] ?? -Infinity).toBeGreaterThanOrEqual(after.pinnedBottom);
  expect(after.noteRow?.[1] ?? Infinity).toBeLessThanOrEqual(640);
  await expect(cue).toHaveCount(0);
  await page.getByTestId('terminal-primary-scroll').evaluate((node) => { (node as unknown as { scrollTop: number }).scrollTop = 0; });
  await expect(page.getByTestId('note-row')).not.toBeInViewport();
  await expect(cue).toHaveCount(0);
  // The game clock has not run since the page loaded, so nothing that outranks the cue has arrived.
  await page.reload();
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  await dismissBoot(page);
  await expect(cue).toBeVisible();
});

test('scrolling the note row into view latches the cue away, and it does not come back on scrolling up', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'the cue is the phone tier\'s');
  await open(page, { width: 360, height: 640 });
  const cue = page.getByTestId('note-cue');
  await expect(cue).toBeVisible();
  await page.getByTestId('note-row').scrollIntoViewIfNeeded();
  await expect(cue).toHaveCount(0);
  await page.getByTestId('terminal-primary-scroll').evaluate((node) => { (node as unknown as { scrollTop: number }).scrollTop = 0; });
  await expect(cue).toHaveCount(0);
  await expect(page.getByTestId('note-row')).not.toBeInViewport();
});

test('desktop shows the note row in its column and never the cue', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'the wider tiers');
  await open(page);
  await expect(page.getByTestId('note-row')).toBeAttached();
  await expect(page.getByTestId('note-cue')).toHaveCount(0);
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
  await expect(page.getByTestId('note-index-heading')).toHaveText('A QUESTION WAITS // 1 of 2, 3 answers below');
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
