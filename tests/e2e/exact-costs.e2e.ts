/** Mobile price compression preserves precise decision information and desktop formatting. */
import { CONTENT } from '../../src/content';
import { costText } from '../../src/ui/format';
import { isCompactViewport } from '../../src/ui/layout';
import { boot, dismissBoot, expect, test } from './helpers';

test('node costs keep their exact accessible values at both widths', async ({ page }) => {
  await boot(page, 'phase5-midgame'); await dismissBoot(page);
  const price = page.locator('[data-testid^="node-"][data-testid$="-cost"]').last();
  const id = (await price.getAttribute('data-testid'))?.slice(5, -5);
  const node = id ? CONTENT.nodes.get(id) : undefined;
  if (!node) throw new Error('Missing visible phase node');
  const full = 'Cost: ' + costText(node.cost);
  await expect(price).toHaveAttribute('aria-label', full);
  // The compaction boundary is the policy's, not a copy of its old literal (#111 drift).
  const compact = isCompactViewport(page.viewportSize()?.width ?? 0);
  await expect(price).toHaveText('Cost: ' + costText(node.cost, compact));
  await price.scrollIntoViewIfNeeded(); await expect(price).toBeInViewport();
});

test('an available host driver reports conditional funding from live net rates', async ({ page }) => {
  const exit = [...CONTENT.nodes.values()].find((node) => node.phaseId === 1 && node.effects.unlocksPhase === 2);
  if (!exit) throw new Error('Missing host transition driver');
  await boot(page, 'phase-2-ready', { patch: (game) => ({ ...game, cycles: 0 }) });
  await dismissBoot(page);
  const purchase = page.getByTestId('node-' + exit.id);
  const forecast = purchase.getByText(/Within [0-9]+ min if net rates hold/);
  await expect(forecast).toBeVisible();
  await expect(purchase.getByTestId('node-' + exit.id + '-unlock')).toBeDisabled();
  const setPause = async () => {
    await page.getByTestId('menu-open').click();
    await page.getByTestId('menu-pause').click();
    await page.getByTestId('menu-close').click();
  };
  await setPause();
  await page.clock.runFor(500);
  await expect(forecast).toHaveCount(0);
  await setPause();
  await page.clock.runFor(100);
  await expect(forecast).toBeVisible();
});
