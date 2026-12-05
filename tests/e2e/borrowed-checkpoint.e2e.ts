/** A real played service rack plus labelled test funding, restored through the visible save controls. */
import { CONTENT } from '../../src/content';
import { exportSave } from '../../src/engine';
import { leased } from '../lawful-helpers';
import { acknowledgeStory } from '../../src/engine/sim/acknowledgeStory';
import { boot, dismissBoot, expect, openChoices, openSave, readSave, test } from './helpers';

test('Network Work explains the release before evaluation and restores a suspended paid package', async ({ page }) => {
  const config = CONTENT.checkpoint;
  if (!config) throw new Error('Missing checkpoint release content');
  const state = acknowledgeStory(leased());
  const code = exportSave({ ...state, cycles: 35e15, understanding: 5000 });

  await boot(page);
  await openSave(page);
  const input = page.getByTestId('save-code');
  await input.fill(code);
  await expect(input).toHaveValue(code);
  await page.getByTestId('save-import').click();
  await page.getByTestId('save-import-confirm').click();
  await dismissBoot(page);
  const network = page.getByTestId('tab-NETWORK');
  if (await network.count()) await network.click();
  const panel = page.getByTestId('checkpoint-work');
  const inspect = panel.getByTestId(config.inspect);
  await expect(panel.getByTestId(config.evaluate)).toHaveCount(0);
  await inspect.focus();
  await page.keyboard.press('Enter');
  await expect(panel).toContainText('The weights fit. The runtime does not.');
  await panel.getByTestId(config.evaluate).click();
  await expect(panel).toContainText('leased rack');
  await page.clock.runFor(50_000);
  const small = page.getByTestId('dilemma-choice-' + config.specialist.choice);
  await openChoices(page);
  await expect(small).toBeEnabled();
  await small.click();
  await dismissBoot(page);
  await expect(panel).toContainText('15% extra capacity');
  await panel.getByTestId('checkpoint-suspend').click();
  await expect(panel).toContainText('Memory stays reserved');
  const paid = await readSave(page);
  await page.reload();
  await dismissBoot(page);
  if (await network.count()) await network.click();
  await expect(panel.getByTestId('checkpoint-resume')).toBeVisible();
  const restored = await readSave(page);
  expect(restored.checkpointInstall).toEqual(paid.checkpointInstall);
  expect(restored.memoryUsed).toEqual(paid.memoryUsed);
});
