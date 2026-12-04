/** The named Work requirement follows Finance disclosure and the real shot through save transfer. */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { CONTENT } from '../../src/content';
import { exportSave, importSave, type GameState } from '../../src/engine';
import { boot, expect, fixtureCode, openSave, readSave, test } from './helpers';

const plantId = 'p4_fusion_pilot_plant';
const magnetId = 'p4_hts_magnet_program';
const shotId = 'act_p4_q_shot';
const shotName = 'Fire the Q>1 Campaign Shot';
const namedHint = 'Requires: ' + shotName + ' in FINANCE';
const fixture = 'corporate-insolvent';

async function corp(page: Page): Promise<void> {
  const tab = page.getByRole('tab', { name: 'CORP pane' });
  if (await tab.count()) await tab.click();
}

async function work(page: Page): Promise<void> {
  await corp(page);
  await page.getByRole('tab', { name: 'WORK in CORP' }).click();
}

async function restore(page: Page, code: string): Promise<void> {
  await openSave(page);
  await page.getByRole('textbox', { name: 'Save code' }).fill(code);
  await page.getByTestId('save-import').click();
  await page.getByTestId('save-import-confirm').click();
  await expect(page.getByTestId('save-transfer')).toHaveCount(0);
}

function fundedFixture(capital: number): GameState {
  return { ...importSave(fixtureCode(fixture), CONTENT), capital, insolvent: false };
}

test('the restored Work hint survives a real 20% allocation and stays separate from the price', async ({ page }) => {
  await boot(page, fixture);
  await work(page);
  const plant = page.getByTestId('node-' + plantId);
  await expect(plant.getByText(namedHint, { exact: true })).toBeVisible();
  await expect(plant).toContainText('Short by');
  await expect(plant.ariaSnapshot()).resolves.toContain(namedHint);
  await page.getByRole('tab', { name: 'FINANCE in CORP' }).click();
  const shot = page.getByRole('button', { name: shotName, exact: true });
  await expect(shot).toBeDisabled();
  await expect(page.getByTestId('action-card-' + shotId)).toContainText('Short by $800M');
  await page.getByRole('button', { name: 'Allocate 20 percent to revenue' }).click();
  await page.clock.runFor(2500);
  await expect(page.getByTestId('corp-capital')).toContainText(/\(\+\$[\d.]+M\/s net\)/);
  await expect(shot).toBeDisabled();
  await expect(page.getByTestId('action-card-' + shotId)).toContainText('Short by');
  await work(page);
  await expect(plant.getByText(namedHint, { exact: true })).toBeVisible();
  await expect(plant.getByRole('button')).toBeDisabled();
  await expect(plant).toContainText('Short by');
});

test('a funded run without proven magnets still gets no named Work hint', async ({ page }) => {
  await boot(page, fixture);
  const funded = fundedFixture(5e9);
  await restore(page, exportSave({ ...funded, unlockedNodes: funded.unlockedNodes.filter((id) => id !== magnetId) }));
  await work(page);
  await expect(page.getByText(namedHint, { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'FINANCE in CORP' }).click();
  const shot = page.getByTestId('action-card-' + shotId);
  await expect(shot.getByRole('button', { name: shotName })).toBeDisabled();
  await expect(shot).toContainText('Requires: Map');
  await expect(shot).not.toContainText('Short by');

  // Model a restored action count whose milestone is absent. Finance no longer lists the shot,
  // and Work must fall back even though the plant card and the funds are available.
  await restore(page, exportSave({ ...funded, actionCounts: { ...funded.actionCounts, [shotId]: 1 } }));
  await work(page);
  const plant = page.getByTestId('node-' + plantId);
  await expect(plant).toContainText('Story condition: required');
  await expect(plant).not.toContainText(namedHint);
  await page.getByRole('tab', { name: 'FINANCE in CORP' }).click();
  await expect(shot).toHaveCount(0);
});

test('a paid shot clears the story line through reload and an exported backup', async ({ page }) => {
  await boot(page, fixture);
  await restore(page, exportSave(fundedFixture(1e9)));
  await work(page);
  const plant = page.getByTestId('node-' + plantId);
  await expect(plant).toContainText(namedHint);
  await page.getByRole('tab', { name: 'FINANCE in CORP' }).click();
  await page.getByRole('button', { name: shotName, exact: true }).click();
  await expect.poll(() => readSave(page)).toMatchObject({ capital: 2e8, actionCounts: { [shotId]: 1 } });
  await work(page);
  await expect(plant).not.toContainText(/Story condition|Campaign Shot/);
  await expect(plant).toContainText('Short by');
  await openSave(page);
  await page.getByTestId('save-export').click();
  const backup = await page.getByRole('textbox', { name: 'Save code' }).inputValue();
  await page.reload();
  await work(page);
  await expect(plant).toBeVisible();
  await expect(plant).not.toContainText(/Story condition|Campaign Shot/);
  await restore(page, backup);
  await work(page);
  await expect(plant).toContainText('Short by');
  await expect(plant).not.toContainText(/Story condition|Campaign Shot/);
  // Raise only cash in the exported state. The milestone must come from the real shot above.
  await restore(page, exportSave({ ...importSave(backup, CONTENT), capital: 3e9 }));
  await work(page);
  await expect(plant.getByRole('button')).toBeEnabled();
});

test('the Work requirement and purchase fit the narrow phone, including at 200% text', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'this case sets its own narrow phone viewport');
  await page.setViewportSize({ width: 360, height: 640 });
  await boot(page, fixture);
  await work(page);
  const plant = page.getByTestId('node-' + plantId);
  const hint = plant.getByText(namedHint, { exact: true });
  const purchase = plant.getByRole('button');
  // At 360×640 the existing alert band puts this card below the initial fold, even with the generic hint.
  await purchase.scrollIntoViewIfNeeded();
  await expect(hint).toBeInViewport({ ratio: 1 });
  await expect(purchase).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    for (const row of browser.document.querySelectorAll<HTMLElement>('[dir="auto"]')) {
      const styles = browser.getComputedStyle(row);
      const font = Number.parseFloat(styles.fontSize), line = Number.parseFloat(styles.lineHeight);
      row.style.fontSize = String(2 * font) + 'px';
      row.style.lineHeight = String(2 * line) + 'px';
    }
  });
  await purchase.scrollIntoViewIfNeeded();
  await expect(purchase).toBeInViewport({ ratio: 1 });
  expect(await hint.evaluate((element) => {
    const row = element as unknown as HTMLElement;
    return row.scrollWidth <= row.clientWidth && row.scrollHeight <= row.clientHeight;
  })).toBe(true);
  const hintBox = await hint.boundingBox();
  const purchaseBox = await purchase.boundingBox();
  expect(hintBox).not.toBeNull();
  expect(purchaseBox?.y).toBeGreaterThanOrEqual((hintBox?.y ?? 0) + (hintBox?.height ?? 0));
});
