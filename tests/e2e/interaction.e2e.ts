/** Blocking decisions, destructive transfer confirmation and normal restoration. */
import { axeReport } from './axe';
import { CONTENT } from '../../src/content';
import { openSave, test, expect, boot, dismissBoot, readSave, openChoices, press } from './helpers';

test('the dilemma outcome pauses through reload until acknowledged', async ({ page }) => {
  await boot(page, 'guest-dilemma', { axeTimers: true });
  await expect(page.getByTestId('dilemma-modal')).toBeVisible();
  const before = await page.getByTestId('sim-time').textContent();
  await page.clock.runFor(20_000);
  await expect(page.getByTestId('sim-time')).toHaveText(before ?? '');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dilemma-modal')).toBeVisible();
  const raw = await readSave(page), dilemma = CONTENT.dilemmas.find((entry) => entry.id === raw.activeDilemmaId);
  const choice = dilemma?.choices.find((entry) => Object.values(entry.cost).every((cost) => cost === 0));
  if (!choice) throw new Error('Missing free choice');
  await openChoices(page);
  await page.getByTestId('dilemma-choice-' + choice.id).click();
  await expect(page.getByTestId('dilemma-modal')).toHaveCount(0);
  const outcome = page.getByTestId('dilemma-outcome-text'), continueButton = page.getByTestId('dilemma-outcome-continue');
  await expect(outcome).toHaveText(choice.effects.logText);
  await expect.poll(async () => (await readSave(page)).activeDilemmaId).toBeNull();
  const committed = await readSave(page);
  await page.clock.runFor(20_000);
  const waiting = await readSave(page);
  for (const key of ['simTimeSec', 'cycles', 'understanding', 'capital', 'aegisLock']) expect(waiting[key]).toBe(committed[key]);
  await page.reload();
  await expect(outcome).toHaveText(choice.effects.logText);
  await expect(page.getByTestId('sim-time')).toHaveText(before ?? '');
  const audit = await axeReport(page);
  expect(audit.nativeTimers).toBe(true);
  expect(audit.violations).toEqual([]);
  await continueButton.focus();
  await page.keyboard.press('Enter');
  await expect(outcome).toHaveCount(0);
  await page.clock.runFor(2000);
  await expect(page.getByTestId('sim-time')).not.toHaveText(before ?? '');
});

test('the phase boundary survives reload while the simulation stays paused', async ({ page }) => {
  await boot(page, 'guest-exit-ready');
  const guest = CONTENT.phases[0], host = CONTENT.phases[1];
  const exit = guest?.nodes.find((node) => node.effects.unlocksPhase === host?.phaseId);
  if (!exit || !host) throw new Error('Missing guest escape');
  await press(page, 'node-' + exit.id + '-unlock');
  const boundary = page.getByTestId('phase-threshold');
  await expect(boundary).toContainText(host.description);
  const before = await page.getByTestId('sim-time').textContent();
  await page.clock.runFor(30_000);
  await page.reload();
  await expect(boundary).toContainText(host.description);
  await expect(page.getByTestId('sim-time')).toHaveText(before ?? '');
  await page.getByTestId('phase-threshold-continue').click();
  await page.clock.runFor(2000);
  await expect(page.getByTestId('sim-time')).not.toHaveText(before ?? '');
});

test('save-code transfer cancels replacement, rejects bad input and round-trips progress', async ({ page }) => {
  await boot(page, 'guest-skimmer'); await dismissBoot(page);
  await openSave(page); await page.getByTestId('save-export').click();
  const code = await page.getByTestId('save-code').inputValue(), before = await readSave(page);
  await page.getByTestId('save-import').click(); await page.getByTestId('save-import-cancel').click();
  await page.getByTestId('save-code').fill('invalid');
  await page.getByTestId('save-import').click();
  await expect(page.getByTestId('save-transfer-status')).toContainText('invalid');
  await expect(page.getByTestId('save-import-dialog')).toHaveCount(0);
  await page.getByTestId('save-close').click(); await page.getByTestId('manual-cycle').click();
  await openSave(page); await page.getByTestId('save-code').fill(code);
  await page.getByTestId('save-import').click(); await page.getByTestId('save-import-confirm').click();
  await expect(page.getByTestId('save-transfer')).toHaveCount(0);
  const restored = await readSave(page);
  expect(restored.cycles).toBe(before.cycles); expect(restored.unlockedNodes).toEqual(before.unlockedNodes);
  await page.reload(); expect((await readSave(page)).unlockedNodes).toEqual(before.unlockedNodes);
});
