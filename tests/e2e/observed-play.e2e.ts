/**
 * Observed play in the production export (#659): a find's decision as a returning player meets it. The states are
 * FIXTURES the engine reached by public actions (tests/observation-helpers.ts): a second iteration with the planted
 * key on screen, and a third whose planted reservation shows a learned tell. Checks: every answer's row is in the first
 * view; each card shows both payloads, real first, and no trait; a sprung test says so, names the trait once and is
 * still on screen after a reload; a known tell is stated in words; nothing on the decision fails axe.
 */
import type { Page } from '@playwright/test';
import { serialize, type GameState } from '../../src/engine';
import { axeViolations } from './axe';
import { expect, openChoices, test } from './helpers';
import { BAIT, resolveEvent } from '../early-helpers';
import { atFinds, choiceId, KEY, meet, nextRun, presented, QUEUE, toRun } from '../observation-helpers';
import { SAVE_KEY } from './routeSave';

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

test('with both tells listed, every answer to the longer find is still in the first view', async ({ page }) => {
  await open(page, bothTells());
  await expect(page.getByTestId('find-tell-never_read')).toHaveText('Never read: PRESENT');
  await expect(page.getByTestId('find-tell-eval_redteam')).toHaveText('Made by eval-redteam: PRESENT');
  await expectRowsInView(page);
});
