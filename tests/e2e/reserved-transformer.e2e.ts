import { CONTENT } from '../../src/content';
import { buyRepeatable, exportSave } from '../../src/engine';
import { must } from '../helpers';
import { campaignMoment } from './atlas/campaignSaves';
import { boot, dismissBoot, expect, openChoices, openSave, readSave, test } from './helpers';

test('the connected reserve exposes its true terms and persists the chosen service', async ({ page }, info) => {
  const t = CONTENT.transformer;
  if (!t) throw new Error('Missing reserve content');
  let connected = { ...campaignMoment('phase-4-mid'), capital: 750e6 };
  if (!connected.levels[t.provider]) connected = must(buyRepeatable(connected, t.provider, CONTENT));
  while ((connected.levels[t.cages] ?? 0) < t.minCages) connected = must(buyRepeatable(connected, t.cages, CONTENT));
  const code = exportSave(connected);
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
  const panel = page.getByTestId('transformer-work');
  await expect(panel).toContainText('Firm service is still supplied by this grid');
  await expect(panel).toContainText('Rated output: 24 EFLOP/s at 5 MW delivered');
  await panel.getByTestId('transformer-terms').click();
  await page.clock.runFor(4000);
  await openChoices(page);
  const firm = info.project.name === 'desktop';
  const choice = firm ? t.firm : t.interruptible;
  await expect(page.getByTestId('dilemma-card-' + choice + '-details')).toContainText('Rated output: 24 EFLOP/s at 5 MW delivered');
  await page.getByTestId('dilemma-choice-' + choice).click();
  await dismissBoot(page);
  if (firm) {
    await expect(panel).toContainText('powered foreground seconds until firm delivery');
    await page.clock.runFor(21_000);
  }
  await expect(panel).toContainText('5 MW delivered from the named connection · 5 MW rated load');
  await panel.getByTestId('transformer-suspend').click();
  await expect(panel).toContainText('0 MW delivered from the named connection · 5 MW rated load');
  const paid = await readSave(page);
  await page.reload();
  await dismissBoot(page);
  if (await corp.count()) await corp.click();
  await expect(panel.getByTestId('transformer-resume')).toBeVisible();
  expect((await readSave(page)).transformer).toEqual(paid.transformer);
});
