/**
 * #652 on the production export: a compounded upgrade price reads at its size, and earlier phases' upgrade folds are
 * closed until pressed. The price was reported as "Cost: 3,493,878,547,811,056 MFLOP" (Phase 4, level 41 of a Phase 3
 * track); the open folds in the report's screenshot were opened by the live journey's player.
 */
import { CONTENT } from '../../src/content';
import { boot, dismissBoot, expect, test } from './helpers';

test('Phase 4 opens with earlier upgrades folded, and a deep track prices at its size once shown', async ({ page }) => {
  const track = [...CONTENT.repeatables.values()].find((rep) => rep.kind === 'UPGRADE' && rep.phaseId === 1 && rep.baseCost.cycles > 0 && rep.maxLevel > 25);
  if (!track) throw new Error('Missing a Phase 1 compute-priced upgrade track');
  await boot(page, 'victory-ready', { patch: (game) => ({ ...game, cycles: 0, levels: { ...game.levels, [track.id]: 25 } }) });
  await dismissBoot(page);
  // The phone opens Phase 4 on another workspace; the guest and host upgrades live in CORE.
  if (await page.getByTestId('reference-older-upgrades-1').count() === 0) await page.getByTestId('tab-CORE').click();
  const fold = page.getByTestId('reference-older-upgrades-1');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(fold).toHaveText(/^\[ \+ \] Earlier upgrades \/\/ /);
  await expect(page.getByTestId('rep-' + track.id)).toHaveCount(0);
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  const card = page.getByTestId('rep-' + track.id);
  await expect(page.getByTestId('rep-' + track.id + '-cost')).toHaveText(/^Cost: about [\d.]{1,4} [kMGTPEZY]?FLOP$/);
  await page.screenshot({ path: test.info().outputPath('scaled-price.png') });
  await expect(card.getByText(/^Short by about [\d.]{1,4} [kMGTPEZY]?FLOP$/)).toBeVisible();
  // No figure grouped past six digits anywhere on the card: "40,951,971" is what the report showed.
  expect(await card.innerText()).not.toMatch(/\d,\d{3},\d{3}/);
});
