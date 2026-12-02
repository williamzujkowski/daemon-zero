/** The disclosed objective is folded after purchase controls at both widths. */
import { boot, core, dismissBoot, expect, test } from './helpers';

test('the current objective discloses the ready network route and how its price is used', async ({ page }, info) => {
  await boot(page, 'phase-2-ready');
  await dismissBoot(page);
  await core(page);
  const objective = page.getByTestId('reference-route-objective');
  const driver = page.getByTestId('objective-driver-p1_bus_0x05_nic');
  await expect(objective).toHaveAttribute('aria-expanded', 'false');
  await expect(driver).toHaveCount(0);
  await objective.click();
  await expect(objective).toHaveAttribute('aria-expanded', 'true');
  await expect(driver).toContainText('Required for this path to Phase 2');
  await expect(page.getByTestId('objective-cost-p1_bus_0x05_nic')).toContainText(/Spend .*FLOP.*Reserve .*MB RAM/);
  if (info.project.name === 'phone') {
    await expect(page.getByTestId('pane-scroll-CORE').locator(':scope > :last-child'))
      .toHaveAttribute('data-testid', 'phone-latest-story');
  }
});
