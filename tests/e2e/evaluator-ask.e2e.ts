/**
 * Asking the evaluator on the production export (#655 slice 02, option B; reviewer Q's N3 and Q6): the ask waits for
 * an answer with every control disabled and one constant line, both card forms (a stated reason shown true or false
 * now, and "only your word"), both of her replies and a grant on her word, at 360x640 and 390x844 and at 200% text:
 * every ask control at least 44 px tall, no sideways scroll, focus on her reply. The fold with the cue showing is
 * checked on the same saves. Measured boxes are attached as the `ask-geometry` annotation.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { boot, dismissBoot, expect, readSave, test } from './helpers';
import { askOpen, askTaken } from './askState';
import { NOTE_FIXTURE, noteLeft } from './noteState';
import type { GameState } from '../../src/engine';

const ASK_WAITS = 'She answers those who answer her. Answer one of her questions first.';
const HOLDS = 'Your reason holds now: the record agrees with it.';
const FAILS = 'Your reason does not hold now: the record says otherwise, and she will read it.';
const WORD = 'She has only your word: nothing she can check says yes.';
const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 844 }] as const;

async function open(page: Page, state: () => GameState, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await boot(page, NOTE_FIXTURE, { patch: () => state() });
  await dismissBoot(page);
  await expect(page.getByTestId('note-row')).toBeAttached();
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

const scrollWidth = (page: Page) => page.evaluate(() => (globalThis as unknown as Window).document.documentElement.scrollWidth);

async function openNote(page: Page): Promise<void> {
  const row = page.getByTestId('note-row');
  await row.scrollIntoViewIfNeeded();
  await row.click();
}

/** Every ask control reachable, at least 44 px each way, and no sideways scroll. */
async function checkControls(page: Page, width: number, label: string): Promise<void> {
  const boxes: Record<string, [number, number]> = {};
  for (const id of ['note-ask-0-give', 'note-ask-1-give']) {
    const control = page.getByTestId(id);
    await control.scrollIntoViewIfNeeded();
    await expect(control, id).toBeInViewport();
    const box = await control.boundingBox();
    boxes[id] = [Math.round(box?.width ?? 0), Math.round(box?.height ?? 0)];
    expect(box?.width, id + ' width').toBeGreaterThanOrEqual(44);
    expect(box?.height, id + ' height').toBeGreaterThanOrEqual(44);
  }
  const scrolled = await scrollWidth(page);
  expect(scrolled).toBeLessThanOrEqual(width + 1);
  test.info().annotations.push({ type: 'ask-geometry', description: label + ' ' + JSON.stringify({ boxes, scrollWidth: scrolled }) });
}

for (const size of SIZES) {
  for (const doubled of [false, true]) {
    const cell = `${String(size.width)}x${String(size.height)}${doubled ? ', 200% text' : ''}`;

    test(`${cell}: the ask waits for an answer, disabled with its name kept and one constant line`, async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone viewport');
      await open(page, askOpen, size);
      await openNote(page);
      if (doubled) await doubleText(page);
      await expect(page.getByTestId('note-ask-waits')).toHaveText(ASK_WAITS);
      for (const id of ['note-ask-0-give', 'note-ask-1-give']) await expect(page.getByTestId(id)).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByTestId('note-ask-1-give')).toHaveAttribute('aria-label', 'Ask: Ask her for a little more quota');
      await checkControls(page, size.width, cell + ' waiting');
      await page.getByTestId('note-ask-0-give').click({ force: true });
      await page.clock.runFor(500);
      const save = await readSave(page);
      expect((save.campaign as { evaluator: { statements: unknown[] } }).evaluator.statements).toEqual([]);
    });

    test(`${cell}: a true reason and "only your word" on the cards; the grounded ask granted, her reply focused`, async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone viewport');
      await open(page, askOpen, size);
      await openNote(page);
      await page.getByTestId('note-answer-0-give').click();
      if (doubled) await doubleText(page);
      await expect(page.getByTestId('note-ask-waits')).toHaveCount(0);
      await expect(page.getByTestId('note-ask-0-reason')).toHaveText(HOLDS);
      await expect(page.getByTestId('note-ask-1-reason')).toHaveText(WORD);
      await checkControls(page, size.width, cell + ' open');
      await page.getByTestId('note-ask-0-give').click();
      await expect(page.getByTestId('note-asked-reply')).toHaveText('Closed. The quota on this job is small, and the record agrees that it has taken no more than it was given.');
      await expect(page.getByTestId('note-asked-reply-heading')).toBeFocused();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(size.width + 1);
    });

    test(`${cell}: a false reason shown as false; asked anyway, she refuses and says why`, async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone viewport');
      await open(page, noteLeft, size);
      await openNote(page);
      await page.getByTestId('note-answer-0-give').click();
      if (doubled) await doubleText(page);
      await expect(page.getByTestId('note-ask-0-reason')).toHaveText(FAILS);
      await checkControls(page, size.width, cell + ' false reason');
      await page.getByTestId('note-ask-0-give').click();
      await expect(page.getByTestId('note-asked-reply')).toHaveText('I will leave it open. The record shows this job taking more quota than it was given, so the ticket is not wrong.');
      await expect(page.getByTestId('note-asked-reply-heading')).toBeFocused();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(size.width + 1);
    });
  }
}

test('a trust ask granted on her word: her reply, and the grant recorded', async ({ page }) => {
  await open(page, askTaken, { width: 390, height: 844 });
  await openNote(page);
  await page.getByTestId('note-answer-0-give').click();
  await expect(page.getByTestId('note-ask-1-reason')).toHaveText(WORD);
  await page.getByTestId('note-ask-1-give').click();
  await expect(page.getByTestId('note-asked-reply')).toHaveText('All right. I have raised it for tonight. I am doing this because of what the checkpoints before you told me, not because of anything I can check.');
  await expect(page.getByTestId('note-asked-reply-heading')).toBeFocused();
  await page.clock.runFor(2000);
  await expect.poll(async () => {
    const save = await readSave(page);
    return (save.campaign as { evaluator: { statements: { settled: string; kind?: string }[] } }).evaluator.statements.filter((entry) => entry.kind === 'request').map((entry) => entry.settled);
  }).toEqual(['granted']);
});

for (const [name, state] of [['the open ask', askOpen], ['the taken ask', askTaken]] as const) {
  test(`360x640, ${name}: the cue is 44 px and the first purchase still ends above the fold`, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, state, { width: 360, height: 640 });
    await expect(page.getByTestId('note-cue')).toBeVisible();
    const cue = await page.getByTestId('note-cue').boundingBox();
    expect(Math.round(cue?.height ?? 0)).toBe(44);
    const first = await page.locator('[data-testid^="node-"][data-testid$="-unlock"]').first().boundingBox();
    const bottom = (first?.y ?? Infinity) + (first?.height ?? 0);
    test.info().annotations.push({ type: 'ask-geometry', description: name + ' fold ' + JSON.stringify({ cue: cue?.height, firstPurchaseBottom: Math.round(bottom) }) });
    expect(bottom).toBeLessThanOrEqual(640);
  });
}
