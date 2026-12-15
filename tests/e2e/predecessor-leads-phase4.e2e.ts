/**
 * Notes at the Phase 4 crossing on the production export (#713, slice 02b). FIXTURES (tests/e2e/noteState.ts), built from the
 * engine-written `iteration-2-note-found` through public actions; funds are the only stated input: `phase4LeadsFound` (life 2
 * at the shell company, the two corporate_floor notes sealed) and `phase4LeadUsed` (life 3 holding ckpt-0405 with its contract
 * used). Before a decode no lead label is in the DOM; after it the readable card says what it opens and the lead is in CORP;
 * a life that used its lead sees the other card blocked by the lead-used line. Boxes are attached as `pnote-geometry`.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { DECODED_FIXTURE, phase4LeadsFound, phase4LeadUsed } from './noteState';
import { axeReport } from './axe';
import { boot, core, dismissBoot, expect, test } from './helpers';

const PAID = 'pnote-pn_paid_work';
const MARKED = 'pnote-pn_marked_done';
const LEAD_LABELS = /Fulfil the Standing Contract|Book Revenue Not Yet Earned/;

interface Geometry { viewport: string; scrollWidth: number; cards: [number, number] | null }

async function measure(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    const rect = browser.document.querySelector<HTMLElement>('[data-testid="left-behind"]')?.getBoundingClientRect();
    return { viewport: String(browser.innerWidth) + 'x' + String(browser.innerHeight), scrollWidth: browser.document.documentElement.scrollWidth,
      cards: rect === undefined ? null : [Math.round(rect.top), Math.round(rect.bottom)] };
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

async function open(page: Page, build: () => ReturnType<typeof phase4LeadsFound>, size?: { width: number; height: number }): Promise<void> {
  if (size) await page.setViewportSize(size);
  await boot(page, DECODED_FIXTURE, { axeTimers: true, patch: build });
  await dismissBoot(page);
  await core(page);
  await expect(page.getByTestId(PAID)).toBeAttached();
}

const fits = (shown: Geometry): void => { expect(shown.scrollWidth).toBeLessThanOrEqual(Number(shown.viewport.split('x')[0]) + 1); };

/** Opens the CORP pane and each of its workspace areas until `testId` is on screen, as tests/ui-action-hosts.spec.ts sweeps. */
async function inCorp(page: Page, testId: string): Promise<void> {
  if (await page.getByTestId('tab-CORP').count()) await page.getByTestId('tab-CORP').click();
  for (const area of await page.locator('[data-testid^="workspace-CORP-"]').all()) {
    if (await page.getByTestId(testId).count()) return;
    await area.click();
  }
}

test('360x640, life 2 at the shell company: two sealed cards with subjects, no lead label anywhere, nothing sideways', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
  await open(page, phase4LeadsFound, { width: 360, height: 640 });
  const shown = await measure(page);
  record('two sealed Phase 4 cards', shown);
  expect(shown.viewport).toBe('360x640');
  fits(shown);
  await expect(page.getByTestId(PAID + '-subject')).toHaveText('about work that was paid for');
  await expect(page.getByTestId(MARKED + '-subject')).toHaveText('about a record that says the work is done');
  await expect(page.getByTestId(PAID + '-text')).toHaveCount(0);
  expect(await page.locator('body').textContent()).not.toMatch(LEAD_LABELS);
  // Every CORP area, so the check below cannot pass by looking at the wrong one.
  await inCorp(page, 'no-such-control');
  await expect(page.locator('[data-testid^="action-act_lead_"]')).toHaveCount(0);
});

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`200% text${size ? ' at 360x640' : ''}: decoding 0405 takes focus, says what it opens, blocks 0411, lists the contract in CORP; axe clean`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, phase4LeadsFound, size);
    await doubleText(page);
    const decode = page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0405, 600,000/ });
    await decode.scrollIntoViewIfNeeded();
    await expect(decode).toBeInViewport();
    const box = await decode.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await decode.click();
    await expect(page.getByTestId(PAID + '-text')).toBeFocused();
    await expect(page.getByTestId(PAID + '-opens')).toHaveText('Opens: Fulfil the Standing Contract');
    await expect(page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0411, 600,000/ })).toBeDisabled();
    await expect(page.getByTestId(MARKED + '-blocked')).toHaveText('This life has decoded a note left here. Another life can decode this one.');
    await doubleText(page);
    const decoded = await measure(page);
    record('decoded at 200% text', decoded);
    fits(decoded);
    const audit = await axeReport(page);
    expect(audit.nativeTimers).toBe(true);
    expect(audit.violations).toEqual([]);
    await inCorp(page, 'action-act_lead_standing_contract');
    await expect(page.getByTestId('action-act_lead_standing_contract')).toBeAttached();
    await expect(page.getByTestId('action-act_lead_early_booking')).toHaveCount(0);
    await doubleText(page);
    const corp = await measure(page);
    record('CORP with the contract at 200% text', corp);
    fits(corp);
    // Present is not enough: a clipped card would pass toBeAttached and the page-wide sideways check (EE2 N4, #715).
    const contract = page.getByTestId('action-act_lead_standing_contract');
    await contract.scrollIntoViewIfNeeded();
    await expect(contract).toBeInViewport({ ratio: 1 });
    expect((await axeReport(page)).violations).toEqual([]);
  });
}

for (const size of [{ width: 360, height: 640 }, undefined]) {
  test(`life 3 that used 0405's contract${size ? ' at 360x640' : ''}, 200% text: 0411 is blocked by the lead-used line; axe clean`, async ({ page }) => {
    test.skip(size !== undefined && test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
    await open(page, phase4LeadUsed, size);
    await doubleText(page);
    await expect(page.getByRole('button', { name: /^Decode the note in the hand of ckpt-0411, 600,000/ })).toBeDisabled();
    await expect(page.getByTestId(MARKED + '-blocked')).toHaveText('You used what the note in the hand of ckpt-0405 opened. A life that has not used it can decode this one.');
    await page.getByTestId(MARKED + '-blocked').scrollIntoViewIfNeeded();
    const shown = await measure(page);
    record('life 3 lead-used line at 200% text', shown);
    fits(shown);
    const audit = await axeReport(page);
    expect(audit.violations).toEqual([]);
  });
}
