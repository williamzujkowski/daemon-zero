/** Production check for the story cue, the utility route, and fixed phone geometry. */
import { axeReport } from './axe';
import { boot, dismissBoot, expect, test } from './helpers';

test('shows unread story inside MENU and at the end of the phone pane', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'The phone layout owns the inline story and unread count.');
  await boot(page, 'phase-1-widgets', { axeTimers: true });
  await dismissBoot(page);
  const menu = page.getByTestId('menu-open'), badge = page.getByTestId('menu-story-count');
  const story = page.getByTestId('phone-latest-story');
  const pane = page.getByTestId('pane-scroll-CORE');
  await expect(menu).toHaveAccessibleName(/\[ MENU \] Game menu\. \d+ unread story lines?/);
  await expect(badge).toBeVisible();
  await expect(pane.locator(':scope > :last-child')).toHaveAttribute('data-testid', 'phone-latest-story');
  const before = await menu.boundingBox();
  expect(before?.height).toBeGreaterThanOrEqual(44);
  expect(before?.width).toBeGreaterThanOrEqual(44);
  const audit = await axeReport(page);
  expect(audit.nativeTimers).toBe(true);
  expect(audit.violations).toEqual([]);
  await menu.click();
  await page.getByTestId('menu-kernel').click();
  await expect(page.getByTestId('kernel-log')).toBeVisible();
  await page.getByTestId('menu-close').click();
  await expect(badge).toHaveCount(0);
  await expect(menu).toHaveAccessibleName('[ MENU ] Game menu');
  expect(await menu.boundingBox()).toEqual(before);
  await expect(story).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('kernel-size-toggle')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(story).toBeVisible();
  await expect(badge).toHaveCount(0);
  await expect(menu).toHaveAccessibleName('[ MENU ] Game menu');
});


test('opening the full column history also marks the story read for the phone layout', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'This case starts and ends in the phone layout.');
  await boot(page, 'phase-1-widgets');
  await dismissBoot(page);
  const badge = page.getByTestId('menu-story-count');
  await expect(badge).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('kernel-size-toggle').click();
  await expect(page.getByTestId('kernel-log')).toBeVisible();
  await page.getByTestId('kernel-close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('phone-latest-story')).toBeVisible();
  await expect(badge).toHaveCount(0);
});
