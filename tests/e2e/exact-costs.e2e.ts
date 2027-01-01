/** Mobile price compression preserves precise decision information and desktop formatting. */
import type { HTMLElement } from 'happy-dom';
import { CONTENT } from '../../src/content';
import { costText } from '../../src/ui/format';
import { isCompactViewport } from '../../src/ui/layout';
import { boot, core, dismissBoot, expect, test } from './helpers';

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

// The longest authored price holds both: "450 TFLOP · 250 understanding · 48 MB · 512 GB" did not say which was which
// (#879). The labels make it longer, so it is read at the supported floor and the baseline phone, at 100% and 200% text.
for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  test('a price holding memory and storage names both and wraps inside its card at ' + String(size.width) + 'x' + String(size.height), async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'sets its own viewport');
    await page.setViewportSize(size);
    await boot(page, 'lineage-parser-ready'); await dismissBoot(page); await core(page);
    const node = [...CONTENT.nodes.values()].find((entry) => entry.phaseId === 1 && entry.cost.memory > 0 && entry.cost.storage > 0);
    if (!node) throw new Error('Missing a host driver that holds data');
    const price = page.getByTestId('node-' + node.id + '-cost');
    await expect(price).toHaveText(/ \d+ MB RAM · \d+ GB storage$/);
    await expect(price).toHaveAttribute('aria-label', / \d+ MB RAM · \d+ GB storage$/);
    const fits = async (text: string) => {
      await price.scrollIntoViewIfNeeded(); await expect(price).toBeInViewport();
      const box = await price.boundingBox(), card = await page.getByTestId('node-' + node.id).boundingBox();
      if (!box || !card) throw new Error('No box at ' + text);
      expect(box.x + box.width, text).toBeLessThanOrEqual(card.x + card.width);
      expect(await price.evaluate((element) => { const own = element as unknown as HTMLElement; return own.scrollWidth - own.clientWidth; }), text).toBeLessThanOrEqual(1);
      info.annotations.push({ type: 'price-height', description: text + ': ' + String(Math.round(box.height)) + ' px' });
      await page.screenshot({ path: info.outputPath('price-' + text + '.png') });
    };
    await fits('100');
    await price.evaluate((element) => { const own = element as unknown as HTMLElement; own.style.fontSize = '28px'; own.style.lineHeight = '38px'; });
    await fits('200');
  });
}
