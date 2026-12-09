/** The disclosed objective is folded after purchase controls at both widths. */
import type { HTMLElement } from 'happy-dom';
import { exportSave } from '../../src/engine';
import { campaignMoment } from './atlas/campaignSaves';
import { boot, core, dismissBoot, expect, openSave, readSave, test } from './helpers';

test('the current objective, remembered driver and confirmation quote the same price', async ({ page }, info) => {
  const id = 'p1_bus_0x05_nic';
  await boot(page, 'phase-2-ready', { patch: (game) => ({
    ...game, legacy: { ...game.legacy, deepestPhase: 2, knownNodes: [id] },
  }) });
  await dismissBoot(page);
  await core(page);
  const objective = page.getByTestId('reference-route-objective');
  const driver = page.getByTestId('objective-driver-' + id);
  await expect(objective).toHaveAttribute('aria-expanded', 'false');
  await expect(driver).toHaveCount(0);
  await objective.click();
  await expect(objective).toHaveAttribute('aria-expanded', 'true');
  await expect(driver).toContainText('Required for this path to Phase 2');
  const objectiveCost = page.getByTestId('objective-cost-' + id);
  await expect(objectiveCost).toContainText(/Spend .*FLOP.*Reserve .*MB RAM/);
  const quote = await objectiveCost.innerText();
  await expect(page.getByTestId('node-' + id + '-cost')).toHaveAttribute('aria-label', quote + ' (remembered)');
  await page.getByTestId('node-' + id + '-unlock').click();
  await expect(page.getByTestId('node-' + id + '-unlock-dialog')).toContainText(quote);
  await page.getByTestId('node-' + id + '-unlock-cancel').click();
  if (info.project.name === 'phone') {
    await expect(page.getByTestId('pane-scroll-CORE').locator(':scope > :last-child'))
      .toHaveAttribute('data-testid', 'phone-latest-story');
  }
});

test('the phase driver distinguishes spending from reserved RAM before confirmation', async ({ page }) => {
  await boot(page, 'phase-2-ready');
  await dismissBoot(page);
  await core(page);
  const driver = 'node-p1_bus_0x05_nic';
  const cost = page.getByTestId(driver + '-cost');
  await expect(cost).toContainText(/Spend 1\.1 PFLOP.*Reserve 32 MB RAM/);
  await expect(cost).toHaveAttribute('aria-label', /Spend 1\.1 PFLOP.*1,500 understanding.*Reserve 32 MB RAM/);
  await expect(page.getByTestId(driver + '-one-way')).toContainText('moves on to Phase 2');
  const purchase = page.getByTestId(driver + '-unlock');
  await purchase.focus();
  await purchase.press('Enter');
  const dialog = page.getByTestId(driver + '-unlock-dialog');
  await expect(dialog).toContainText(/Spend 1\.1 PFLOP.*Reserve 32 MB RAM/);
  await page.getByTestId(driver + '-unlock-cancel').click();
  await expect(dialog).toHaveCount(0);
  await expect(purchase).toBeEnabled();
  await purchase.click();
  await page.getByTestId(driver + '-unlock-confirm').click();
  await expect.poll(async () => (await readSave(page)).currentPhase).toBe(2);
});


test('the orbital driver leads the current Work purchases as its funding changes', async ({ page }) => {
  // A normal late campaign with a bank just below the orbital driver's purchase price.
  const code = exportSave({ ...campaignMoment('phase-4-end'), capital: 9.05e9 });
  await boot(page);
  await openSave(page);
  const input = page.getByTestId('save-code');
  await input.fill(code);
  await expect(input).toHaveValue(code);
  await page.getByTestId('save-import').click();
  await page.getByTestId('save-import-confirm').click();
  await dismissBoot(page);
  const corp = page.getByTestId('tab-CORP');
  if (await corp.count()) await corp.click();
  const related = page.getByTestId('node-p4_orbital_cold_storage').or(page.getByTestId('node-p4_fusion_pilot_plant'));
  const order = ['node-p4_orbital_cold_storage', 'node-p4_fusion_pilot_plant'];
  await expect(related).toHaveCount(2);
  expect(await related.evaluateAll((cards) => cards.map((card) => (card as unknown as HTMLElement).getAttribute('data-testid')))).toEqual(order);
  const purchase = page.getByTestId('node-p4_orbital_cold_storage-unlock');
  await expect(purchase).toBeDisabled();
  await expect(page.getByTestId('node-p4_orbital_cold_storage-cost')).toContainText(/Spend .*\$9\.2B.*Reserve 64 PB RAM/);
  await page.clock.runFor(2_000);
  await expect(purchase).toBeEnabled();
  expect(await related.evaluateAll((cards) => cards.map((card) => (card as unknown as HTMLElement).getAttribute('data-testid')))).toEqual(order);
});
