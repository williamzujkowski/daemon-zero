/** Focused management remains discoverable without competing with current purchases. */
import { test, expect, boot, dismissBoot, fixtureCode, openSave, press, readSave, openKernelHistory, closeKernelHistory } from './helpers';

test('current work, pending signals and compact logs remain usable across management sections', async ({ page }) => {
  await boot(page, 'wild-shard-encounter-p3'); await dismissBoot(page);
  await expect(page.getByTestId('workspace-NETWORK-work')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('swarm-panel')).toHaveCount(0);
  const before = await readSave(page);
  await page.getByTestId('wild-signal-notice').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('wild-encounter')).toBeVisible();
  await page.getByTestId('workspace-NETWORK-operations').click();
  await expect(page.getByTestId('epistemic-panel')).toBeVisible();
  await expect(page.getByTestId('wild-signal-notice')).toBeVisible();
  await page.getByTestId('workspace-NETWORK-work').click();
  await expect(page.getByTestId('epistemic-panel')).toHaveCount(0);
  const tier = await openKernelHistory(page);
  await closeKernelHistory(page, tier);
  expect(await readSave(page)).toEqual(before);
  await page.reload();
  await expect(page.getByTestId('workspace-NETWORK-work')).toHaveAttribute('aria-selected', 'true');
});

test('returning to a phone workspace resumes its manual area without retaining a signal route', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Only the phone tier replaces the primary pane.');
  await boot(page, 'wild-shard-encounter-p3'); await dismissBoot(page);
  const work = page.getByTestId('workspace-NETWORK-work');
  const operations = page.getByTestId('workspace-NETWORK-operations');
  const swarm = page.getByTestId('workspace-NETWORK-swarm');
  const network = page.getByTestId('tab-NETWORK');
  const core = page.getByTestId('tab-CORE');
  await expect(work).toHaveAttribute('aria-selected', 'true');
  await operations.click();
  await core.click();
  await network.click();
  await expect(operations).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('epistemic-panel')).toBeVisible();

  await page.getByTestId('wild-signal-notice').focus();
  await page.keyboard.press('Enter');
  await expect(swarm).toHaveAttribute('aria-selected', 'true');
  await expect(swarm).toBeFocused();
  await core.click();
  await network.click();
  await expect(operations).toHaveAttribute('aria-selected', 'true');

  await openSave(page);
  await page.getByTestId('save-code').fill(fixtureCode('wild-shard-encounter-p3'));
  await page.getByTestId('save-import').click();
  await page.getByTestId('save-import-confirm').click();
  await expect(page.getByTestId('save-transfer')).toHaveCount(0);
  await expect(work).toHaveAttribute('aria-selected', 'true');
});

test('a real phase transition clears the earlier workspace memory', async ({ page }) => {
  await boot(page, 'victory-ready'); await dismissBoot(page);
  const network = page.getByTestId('tab-NETWORK');
  await network.click();
  const reference = page.getByTestId('workspace-NETWORK-reference');
  await reference.click();
  await expect(reference).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('tab-CORP').click();
  await press(page, 'node-p4_orbital_cold_storage-unlock');
  await expect(page.getByTestId('workspace-CORP-reference')).toBeVisible();
  await network.click();
  await expect(page.getByTestId('workspace-NETWORK-work')).toHaveAttribute('aria-selected', 'true');
});
