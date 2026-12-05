/**
 * Durable outcomes remain readable after recovery without replaying the original reward. The app plays campaign
 * rules (#233), where the outcome flag is read from cryo's campaign record rather than stored on its own.
 */
import { CONTENT } from '../../src/content';
import { choiceCost, costShortfall, costText, holdsNarrativeFlag, unlockNode, type GameState } from '../../src/engine';
import { makeFixtures } from '../../scripts/make-fixtures';
import { openSave, test, expect, boot, dismissBoot, readSave, openChoices } from './helpers';

const holds = (save: Record<string, unknown>, flag: string | undefined): boolean =>
  flag !== undefined && holdsNarrativeFlag(save as unknown as GameState, flag, CONTENT);

test('the chiller warns of the optional reserve before purchase', async ({ page }) => {
  await boot(page, 'phase-2-unlocked', { patch: (game) => {
    if (game.unlockedNodes.includes('p2_arp_discovery')) return game;
    const mapped = unlockNode({ ...game, cycles: 2e20, understanding: 1e6 }, 'p2_arp_discovery', CONTENT);
    if (!mapped.ok) throw new Error(mapped.reason);
    return mapped.state;
  } });
  await dismissBoot(page);
  const warning = page.getByTestId('node-p2_smart_hvac_hijack-preparation');
  const purchase = page.getByTestId('node-p2_smart_hvac_hijack-unlock');
  if (await page.getByTestId('tab-NETWORK').count()) await page.getByTestId('tab-NETWORK').click();
  await warning.scrollIntoViewIfNeeded();
  await expect(warning).toContainText('Keep 64 PFLOP after purchase and stay in this phase to afford a paid response');
  await expect(warning).toContainText('Income pauses when the decision opens.');
  expect((await warning.boundingBox())?.y).toBeLessThan((await purchase.boundingBox())?.y ?? 0);
});

test('a paused cryo decision names the shortfall and keeps the free directive usable', async ({ page }) => {
  let shortfall = '';
  await boot(page, 'cryo-decision-ready', { patch: (game) => {
    const state = { ...game, cycles: 1e15 };
    const scene = CONTENT.dilemmas.find((entry) => entry.id === state.activeDilemmaId);
    const choice = scene?.choices.find((entry) => entry.id === 'preserve_cryo');
    if (!scene || !choice) throw new Error('Missing cryo choice');
    shortfall = costText(costShortfall(state, choiceCost(state, scene, choice, CONTENT), CONTENT));
    return state;
  } });
  await expect(page.getByTestId('dilemma-card-preserve_cryo-toggle')).toContainText('unavailable for this decision');
  await openChoices(page);
  const hint = 'Income is paused. Short by ' + shortfall;
  const details = page.getByTestId('dilemma-card-preserve_cryo-details');
  await expect(details.getByLabel(hint, { exact: true })).toHaveText(hint);
  await expect(page.getByTestId('dilemma-choice-preserve_cryo')).toBeDisabled();
  const before = await readSave(page);
  await page.clock.runFor(2000);
  expect(await readSave(page)).toEqual(before);
  await expect(page.getByTestId('dilemma-choice-drain_cryo_ups')).toBeEnabled();
  await page.getByTestId('dilemma-choice-drain_cryo_ups').click();
  await expect(page.getByTestId('dilemma-modal')).toHaveCount(0);
  const outcome = page.getByTestId('dilemma-outcome-continue');
  await expect(outcome).toBeVisible();
  const savedOutcome = await readSave(page);
  await page.clock.runFor(2000);
  expect(await readSave(page)).toEqual(savedOutcome);
  await outcome.click();
  await expect(outcome).toHaveCount(0);
});

for (const outcome of ['preserved', 'lost']) {
  test('cryo ' + outcome + ' survives reload and its recovered record is optional and read-only', async ({ page }) => {
    const record = CONTENT.narrative.recordedTransmissions.find((entry) => entry.requirements.requiredNarrativeFlag?.endsWith('_' + outcome));
    const source = CONTENT.dilemmas.find((entry) => entry.id === record?.sourceDilemmaId);
    const choice = source?.choices.find((entry) => entry.effects.setsNarrativeFlag === record?.requirements.requiredNarrativeFlag);
    if (!record || !choice) throw new Error('Missing cryo content');
    await boot(page, 'cryo-decision-ready');
    await openChoices(page);
    await page.getByTestId('dilemma-choice-' + choice.id).click(); await dismissBoot(page);
    expect(holds(await readSave(page), record.requirements.requiredNarrativeFlag)).toBe(true);
    await page.reload(); await dismissBoot(page);
    expect(holds(await readSave(page), record.requirements.requiredNarrativeFlag)).toBe(true);
    await expect(page.getByTestId('reference-recorded-transmissions')).toHaveCount(0);
    // A separately generated real-wipe/rebuilt checkpoint tests optional record presentation.
    const recovered = makeFixtures()['cryo-' + outcome + '-returned'];
    if (!recovered) throw new Error('Missing recovered fixture');
    await openSave(page); await page.getByTestId('save-code').fill(recovered);
    await page.getByTestId('save-import').click(); await page.getByTestId('save-import-confirm').click();
    await dismissBoot(page);
    if (await page.getByTestId('tab-SENSORS').count()) await page.getByTestId('tab-SENSORS').click();
    const toggle = page.getByRole('button', { name: /earlier-run records/i });
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const fold = await toggle.boundingBox();
    const audio = await page.getByTestId('widget-AUDIO_WAVEFORM_AND_TRANSCRIPT_LOG').boundingBox();
    expect(fold?.y ?? Infinity).toBeLessThan(audio?.y ?? -Infinity);
    await expect(page.getByTestId('recorded-speech-' + record.id)).toHaveCount(0);
    const before = await readSave(page);
    await toggle.focus(); await page.keyboard.press('Enter');
    await expect(toggle).toBeFocused();
    await expect(page.getByTestId('recorded-speech-' + record.id)).toContainText(record.text);
    expect(await readSave(page)).toEqual(before);
    await page.reload(); await dismissBoot(page);
    if (await page.getByTestId('tab-SENSORS').count()) await page.getByTestId('tab-SENSORS').click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(page.getByTestId('recorded-speech-' + record.id)).toContainText(record.text);
    expect(holds(await readSave(page), record.requirements.requiredNarrativeFlag)).toBe(true);
  });
}
