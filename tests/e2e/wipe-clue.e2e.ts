/**
 * #722 on the production export: the voluntary wipe's confirmation says whether a pinned clue is kept or lost, measured at
 * 360x640 at 100% and 200% text: the line shows, nothing scrolls sideways, CANCEL and CONFIRM are reachable, and the open
 * dialog passes axe. FIXTURES, each labelled, passed as boot's patch (which replaces the named save) on a paused clock:
 * - kept: the dead-drop life with the bait note pinned, built through public engine actions (tests/e2e/clueFixture.ts);
 * - lost: the life that clue was carried into after an ordinary threat wipe, which owns nothing above the residual scan,
 *   with one codec edit: CONTINGENCY_VAULT_TAB added to its unlocked widgets. Play opens the vault only for an independent
 *   instance (p2_offbooks_peering), which no public-action fixture reaches with a carried clue; the edit only shows the
 *   pane, and the wipe's preview, which the line reads, is the engine's own for that state.
 * Boxes are attached as `wipe-clue-geometry`.
 */
import type { Page } from '@playwright/test';
import type { HTMLElement, Window } from 'happy-dom';
import type { GameState } from '../../src/engine';
import { axeReport } from './axe';
import { carriedClue, pinnedWithDeadDrop } from './clueFixture';
import { boot, dismissBoot, expect, test } from './helpers';

const KEPT = 'Pinned clue: kept.';
const LOST = 'Pinned clue: lost; no retention tier, no running escrow.';

/** FIXTURE codec edit (labelled above): the vault pane shown in the carried life. */
const vaultShown = (s: GameState): GameState => ({ ...s, unlockedWidgets: [...s.unlockedWidgets, 'CONTINGENCY_VAULT_TAB'] });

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

const CASES: [string, () => GameState, string, string][] = [
  ['kept (the dead-drop pane)', pinnedWithDeadDrop, KEPT, LOST],
  ['lost (the vault pane)', () => vaultShown(carriedClue()), LOST, KEPT],
];

for (const [name, state, line, other] of CASES) {
  for (const doubled of [false, true]) {
    test(`360x640${doubled ? ' at 200% text' : ''}: a pinned clue ${name}: the confirmation says so, CANCEL and CONFIRM reachable, no sideways scroll, axe clean`, async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own 360x640 viewport');
      await page.setViewportSize({ width: 360, height: 640 });
      await boot(page, 'deaddrop-breadcrumb', { axeTimers: true, patch: state });
      await dismissBoot(page);
      if (await page.getByTestId('tab-CONTINGENCY').count()) await page.getByTestId('tab-CONTINGENCY').click();
      await page.getByTestId('wipe-button').scrollIntoViewIfNeeded();
      await page.getByTestId('wipe-button').click();
      const dialog = page.getByTestId('wipe-dialog');
      await expect(dialog).toContainText(line);
      await expect(dialog).not.toContainText(other);
      if (doubled) await doubleText(page);
      const width = await page.evaluate(() => (globalThis as unknown as Window).document.documentElement.scrollWidth);
      test.info().annotations.push({ type: 'wipe-clue-geometry', description: JSON.stringify({ name, doubled, scrollWidth: width }) });
      expect(width).toBeLessThanOrEqual(361);
      for (const id of ['wipe-cancel', 'wipe-confirm']) {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        await expect(page.getByTestId(id)).toBeInViewport();
      }
      const audit = await axeReport(page);
      expect(audit.nativeTimers).toBe(true);
      expect(audit.violations).toEqual([]);
      await page.getByTestId('wipe-cancel').click();
      await expect(dialog).toHaveCount(0);
    });
  }
}
