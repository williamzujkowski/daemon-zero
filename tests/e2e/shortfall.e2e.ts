/** A shortfall describes the balance or capacity missing now. Forecasts remain separate. */
import type { Page } from '@playwright/test';
import { CONTENT } from '../../src/content';
import { frozenShare } from '../../src/engine';
import { boot, dismissBoot, expect, test } from './helpers';

async function corporateWork(page: Page) {
  await dismissBoot(page);
  const corp = page.getByTestId('tab-CORP');
  if (await corp.count()) await corp.click();
}

test('an insolvent purchase describes the missing capital without implying it will accumulate', async ({ page }) => {
  await boot(page, 'corporate-insolvent', { patch: (state) => {
    expect(state.capital).toBe(0);
    expect(state.rates.capitalPerSec).toBeLessThan(0);
    return state;
  } });
  await corporateWork(page);
  await expect(page.getByTestId('insolvency-warning')).toContainText('INSOLVENT');
  const shortfall = page.getByText('Short by $2.5B', { exact: true }).first();
  await expect(shortfall).toBeVisible();
  await expect(shortfall).toHaveAttribute('aria-label', 'Short by $2.5B');
});

test('a purchase blocked by a capital freeze keeps the frozen share in its label', async ({ page }) => {
  await boot(page, 'corporate-insolvent', { patch: (state) => {
    const frozen = {
      ...state, capital: 1e9, alertLevel: 2, suspicion: (CONTENT.balance.escalation[1]?.at ?? 0) + 1,
      levels: { ...state.levels, op_retainer_lawyer: 0 },
      disabledNodes: [...new Set([...state.disabledNodes, 'p4_k_street_lobbyists'])],
    };
    expect(frozenShare(frozen, CONTENT)).toBe(0.3);
    return frozen;
  } });
  await corporateWork(page);
  const shortfall = page.getByText(/^Short by .*\(30% of capital is frozen\)$/).first();
  await expect(shortfall).toBeVisible();
  await expect(shortfall).toHaveAttribute('aria-label', /^Short by [^()]+ \(30% of capital is frozen\)$/);
  await expect(shortfall).not.toHaveAttribute('aria-label', /at the current rate/);
});
