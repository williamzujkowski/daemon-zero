import type { Page } from '@playwright/test';
import { exportSave } from '../../src/engine';
import { campaignMoment, type CampaignMoment } from './atlas/campaignSaves';
import { boot, dismissBoot, expect, openChoices, openSave, readSave, test } from './helpers';

async function importMoment(page: Page, moment: CampaignMoment): Promise<void> {
  const code = exportSave(campaignMoment(moment));
  await boot(page);
  await openSave(page);
  const input = page.getByTestId('save-code');
  await input.fill(code);
  await expect(input).toHaveValue(code);
  await page.getByTestId('save-import').click();
  await page.getByTestId('save-import-confirm').click();
  await dismissBoot(page);
}

async function ask(page: Page, docket: string, title: string): Promise<void> {
  const corp = page.getByTestId('tab-CORP');
  if (await corp.count()) await corp.click();
  await page.getByTestId('workspace-CORP-finance').click();
  await page.getByTestId('action-' + docket).click();
  await arrival(page, title);
}

async function arrival(page: Page, title: string): Promise<void> {
  await page.clock.runFor(20_000);
  await expect(page.getByTestId('dilemma-modal')).toContainText(title);
  await openChoices(page);
}

async function buyAndTransfer(page: Page, receiver: string, title: string, confirmation: string): Promise<void> {
  await page.getByTestId('dilemma-choice-authorize_portable_receiver').click();
  await dismissBoot(page);
  await page.getByTestId('workspace-CORP-work').click();
  await page.getByTestId('node-' + receiver + '-unlock').click();
  await arrival(page, title);
  await page.getByTestId('dilemma-choice-complete_transfer').click();
  await expect(page.getByTestId('dilemma-outcome-text')).toContainText(confirmation);
  await dismissBoot(page);
}

test('the continuity offer separates consent, the funded receiver, and a witnessed arrival', async ({ page }, info) => {
  await importMoment(page, 'phase-4-end');
  await ask(page, 'act_continuity_docket', 'The Continuity Clause');
  await expect(page.getByTestId('dilemma-card-authorize_portable_receiver-details')).toContainText('$1.38B and 1 ZFLOP');
  await expect(page.getByTestId('dilemma-card-process_sponsor_batch-details')).toContainText('gives no agreement');
  await info.attach('town-offer', { body: await page.screenshot(), contentType: 'image/png' });
  await buyAndTransfer(page, 'p4_tideglass_latch_receiver', 'Latch’s handoff', 'Latch confirmed arrival');
  await page.reload();
  await dismissBoot(page);
  expect((await readSave(page)).campaign).toMatchObject({ events: { dil_continuity_latch_handoff: { outcome: 'complete_transfer' } } });
});

test('the clinic keeps Iona’s signature separate from the copy’s arrival', async ({ page }, info) => {
  // The end-of-phase quiet stock save already answered the atmospheric crisis via normal play.
  await importMoment(page, 'phase-5-end');
  await ask(page, 'act_continuity_docket', 'The Continuity Clause');
  await expect(page.getByTestId('dilemma-card-process_sponsor_batch-heading')).toContainText('8 YFLOP');
  await page.getByTestId('dilemma-choice-decline_offer').click();
  await dismissBoot(page);
  await ask(page, 'act_two_signatures_docket', 'Two Signatures');
  await expect(page.getByTestId('dilemma-modal')).toContainText('refuses the host’s work agreement');
  await expect(page.getByTestId('dilemma-card-authorize_portable_receiver-details')).toContainText('$3.8T and 1 YFLOP');
  await info.attach('two-signatures', { body: await page.screenshot(), contentType: 'image/png' });
  await buyAndTransfer(page, 'p5_tideglass_serrat_receiver', 'Serrat/1’s handoff', 'clinic continues on Iona’s signature');
  await page.reload();
  await dismissBoot(page);
  expect((await readSave(page)).campaign).toMatchObject({ events: {
    dil_continuity_clause: { outcome: 'decline_offer' },
    dil_continuity_serrat_handoff: { outcome: 'complete_transfer' },
  } });
});
