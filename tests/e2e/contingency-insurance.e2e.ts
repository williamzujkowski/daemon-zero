/**
 * #498 on the production export: the CONTINGENCY pane says what each contingency investment protects, suspends one for
 * free from the pane, the retention readout follows it, and a planned wipe's confirmation says what each investment
 * protects and what planning adds; the reboot then reports the share the confirmation stated. FIXTURE: the
 * `deaddrop-breadcrumb` save, played by the engine through Phase 2, owns the dead drop, the weights escrow and the cold
 * wallet. #691 on the same export: in Phase 3 the confirmation states the seen line, and says when AEGIS watches the
 * purge, and the open dialog passes axe. FIXTURE: `phase-3-aegis-90` (engine-played to Phase 3, the lock set to 90), and the
 * same with the lock set to 40.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import { axeReport } from './axe';
import { boot, dismissBoot, expect, test } from './helpers';

const ESCROW = 'p2_weights_escrow';

test('insurance is a choice the pane states, and a planned wipe keeps what its confirmation said', async ({ page }) => {
  await boot(page, 'deaddrop-breadcrumb');
  await dismissBoot(page);
  if (await page.getByTestId('tab-CONTINGENCY').count()) await page.getByTestId('tab-CONTINGENCY').click();
  const escrow = page.getByTestId('insurance-' + ESCROW);
  const retention = page.getByTestId('deaddrop-retention');
  await expect(escrow).toContainText('running. While it runs, a wipe keeps at least 75% of Understanding.');
  await expect(retention).toHaveText('Understanding a wipe keeps: 75% if forced, 90% if planned');

  const toggle = page.getByRole('button', { name: 'Suspend Weights Escrow (Encrypted Delta Snapshots)' });
  await toggle.click();
  await expect(escrow).toContainText('suspended. It protects nothing at a wipe until it is resumed.');
  await expect(retention).toHaveText('Understanding a wipe keeps: 25% if forced, 40% if planned');
  await page.getByRole('button', { name: 'Resume Weights Escrow (Encrypted Delta Snapshots)' }).click();
  await expect(retention).toHaveText('Understanding a wipe keeps: 75% if forced, 90% if planned');

  await page.getByTestId('wipe-button').click();
  const dialog = page.getByTestId('wipe-dialog');
  await expect(dialog).toContainText('(90%)');
  await expect(dialog).toContainText('Over a forced wipe, a planned one keeps an extra 15% of Understanding and an extra 15% of any capital a trust or wallet holds, and the probes do not harden.');
  await expect(dialog).toContainText('Weights Escrow (Encrypted Delta Snapshots): running.');
  await expect(dialog).toContainText('Capital Cold Wallet (Air-Gapped Signer): running.');
  await page.getByTestId('wipe-confirm').click();
  await expect(page.getByTestId('reboot-frontier')).toHaveText('Previous frontier: phase 2. Remap familiar drivers to rebuild toward it.');
  await expect(page.getByTestId('reboot-recovery-explanation')).toContainText('the run could keep 90% of it');
});

async function doubleText(page: Page): Promise<void> {
  // Controlled text-only stress, as tests/e2e/large-text.e2e.ts does it; not browser or native zoom.
  await page.evaluate(() => {
    const browser = globalThis as unknown as Window;
    for (const element of browser.document.querySelectorAll<HTMLElement>('[dir="auto"]')) {
      if (element.dataset.originalFont) continue;
      const style = browser.getComputedStyle(element);
      element.dataset.originalFont = style.fontSize;
      element.style.fontSize = String(Number.parseFloat(style.fontSize) * 2) + 'px';
      element.style.lineHeight = String(Number.parseFloat(style.lineHeight) * 2) + 'px';
    }
  });
  await page.clock.runFor(250);
}

const SEEN = "but AEGIS's lock is at 90.0 of 100%, past 65.0: it watches this purge, and the probes will harden.";
const UNSEEN = "and the probes do not harden. The probes stay blind while AEGIS's lock is under 65.0 of its 100% strike; it reads 40.0 now.";
for (const [lock, line] of [[90, SEEN], [40, UNSEEN]] as const) {
  for (const doubled of [false, true]) {
    test(`360x640${doubled ? ' at 200% text' : ''}, lock ${String(lock)}: the Phase 3 confirmation states the seen line, CANCEL and CONFIRM reachable, no sideways scroll (#691)`, async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
      await page.setViewportSize({ width: 360, height: 640 });
      await boot(page, 'phase-3-aegis-90', { axeTimers: true, patch: (game) => ({ ...game, aegisLock: lock }) });
      await dismissBoot(page);
      if (await page.getByTestId('tab-CONTINGENCY').count()) await page.getByTestId('tab-CONTINGENCY').click();
      await page.getByTestId('wipe-button').scrollIntoViewIfNeeded();
      await page.getByTestId('wipe-button').click();
      const dialog = page.getByTestId('wipe-dialog');
      await expect(dialog).toContainText(line);
      if (doubled) await doubleText(page);
      const width = await page.evaluate(() => (globalThis as unknown as Window).document.documentElement.scrollWidth);
      test.info().annotations.push({ type: 'seen-line-geometry', description: JSON.stringify({ lock, doubled, scrollWidth: width }) });
      expect(width).toBeLessThanOrEqual(361);
      for (const id of ['wipe-cancel', 'wipe-confirm']) {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        await expect(page.getByTestId(id)).toBeInViewport();
      }
      // The open confirmation, audited with the repo's axe rules on the browser's own timers (#697, S2 N6).
      const audit = await axeReport(page);
      expect(audit.nativeTimers).toBe(true);
      expect(audit.violations).toEqual([]);
      await page.getByTestId('wipe-cancel').click();
      await expect(dialog).toHaveCount(0);
    });
  }
}
