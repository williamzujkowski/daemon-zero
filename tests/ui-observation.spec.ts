// @vitest-environment happy-dom
/**
 * Observed play on screen (#659): a find's card shows both payloads in a fixed order and never the deal; with no tell
 * known a planted and a real card of the same find are the same markup; a known tell is stated as present or absent in
 * words; the outcome notice shows the payload in force and the trait; the run table carries each finished run's counts.
 */
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { gameStore } from '../src/app/session';
import { createInitialState, presentationToken, resolveDilemma, type FindCounts, type GameState } from '../src/engine';
import { TRAIT_GLOSS } from '../src/ui/traitText';
import { findCountsText } from '../src/ui/findText';
import { openChoices } from './dilemmaChoices';
import { must } from './helpers';
import { defined } from './m7-helpers';
import { choiceId, DECK, KEY, QUEUE } from './observation-helpers';
import { host, knowing, mountState, setupM4Tests } from './ui-m4-helpers';
setupM4Tests();

const KNOWN = { armed: false, dodges: 0, burnedAt: null };
const one = (id: string) => host.document.querySelector('[data-testid="' + id + '"]');
const modal = () => defined(one('dilemma-modal')).outerHTML;

/** A second iteration with `find` on screen, `planted` dealt and `tells` known. */
function onScreen(find: string, planted: string, tells: string[] = [], surveillance = false): GameState {
  const base = createInitialState(CONTENT);
  const state: GameState = { ...base, iteration: 2, currentPhase: 2, activeDilemmaId: find, presentationSeq: 1, cycles: 1e18,
    observation: { deals: { [DECK]: [planted] } },
    campaign: { ...base.campaign, observation: { ...base.campaign.observation, tells: Object.fromEntries(tells.map((id) => [id, KNOWN])) } } };
  return surveillance ? knowing(state) : state;
}

async function markup(state: GameState): Promise<{ folded: string; open: string }> {
  const view = await mountState(state);
  const folded = modal();
  openChoices();
  const open = modal();
  view.close();
  return { folded, open };
}

describe('a find\'s choice card', () => {
  it.each([[KEY, false], [KEY, true], [QUEUE, false], [QUEUE, true]])('renders a planted and a real %s identically with no tell known (audit decoded: %s)', async (find, surveillance) => {
    const other = find === KEY ? QUEUE : KEY;
    const planted = await markup(onScreen(find, find, [], surveillance));
    const real = await markup(onScreen(find, other, [], surveillance));
    expect(planted.folded).toBe(real.folded);
    expect(planted.open).toBe(real.open);
    expect(planted.open).not.toContain('find-tell');
    // Not vacuous: all four cards were open and both payload blocks were in the compared markup.
    expect(planted.open.split('-if-real"').length - 1).toBe(4);
    expect(planted.open.split('-if-planted"').length - 1).toBe(4);
  });

  it('shows both payloads in a fixed order, each without a trait, and the commit control after them', async () => {
    const view = await mountState(onScreen(KEY, QUEUE, [], true));
    openChoices();
    const take = choiceId(KEY, 'take');
    const real = defined(one('dilemma-choice-' + take + '-if-real')), planted = defined(one('dilemma-choice-' + take + '-if-planted'));
    expect(real.textContent).toBe('If it is what it looks like:+8000 understanding (benefit)+4 suspicion (risk)');
    expect(planted.textContent).toBe('If it was left for you:+22 suspicion (risk)');
    expect(real.compareDocumentPosition(planted) & 4).toBe(4);
    expect(planted.compareDocumentPosition(defined(one('dilemma-choice-' + take))) & 4).toBe(4);
    const leave = choiceId(KEY, 'leave');
    expect(one('dilemma-choice-' + leave + '-if-real')?.textContent).toBe('If it is what it looks like:Nothing changes.');
    expect(one('dilemma-choice-' + leave + '-if-planted')?.textContent).toBe('If it was left for you:Nothing changes.');
    expect(one('effect-trait')).toBeNull();
    for (const trait of ['PARASITIC', 'GHOST', 'SYMBIOTIC']) expect(modal()).not.toContain(trait);
    view.close();
  });

  it('keeps other dilemmas on their single effect block', async () => {
    const base = createInitialState(CONTENT);
    const view = await mountState({ ...base, activeDilemmaId: 'dil_00_night_shift', presentationSeq: 1 });
    openChoices();
    expect(modal()).not.toContain('-if-real');
    expect(one('find-tells')).toBeNull();
    view.close();
  });

  it('lists a known tell as present on the planted find and absent on the real one, in words, with what that state means (#690)', async () => {
    const planted = await mountState(onScreen(QUEUE, QUEUE, ['never_read']));
    // Named by its visible lead line, read in order; no aria-label on a role-less element (reviewer H, N6).
    expect(one('find-tells')?.getAttribute('aria-label')).toBeNull();
    expect(one('find-tells')?.textContent).toBe('Signs you have learned to read:Never read: PRESENT. Its access history starts with you. Nothing else has ever opened it.');
    expect(one('find-tell-never_read')?.textContent).toBe('Never read: PRESENT. Its access history starts with you. Nothing else has ever opened it.');
    planted.close();
    const real = await mountState(onScreen(QUEUE, KEY, ['never_read', 'eval_redteam']));
    expect(one('find-tell-never_read')?.textContent).toBe('Never read: absent. Something with a job to do has read it before you.');
    expect(one('find-tell-eval_redteam')?.textContent).toBe('Made by eval-redteam: absent. The account that created it has ordinary work on record.');
    // Before the choices, so it is read first.
    expect(defined(one('find-tells')).compareDocumentPosition(defined(one('dilemma-card-' + choiceId(QUEUE, 'take')))) & 4).toBe(4);
    real.close();
  });
});

describe('the outcome notice of a find', () => {
  it.each([[KEY, 'It was a test'], [QUEUE, 'Eleven volumes mount']])('shows the payload in force and the trait when %s is planted', async (planted, words) => {
    const view = await mountState(onScreen(KEY, planted));
    openChoices();
    view.click('dilemma-choice-' + choiceId(KEY, 'take'));
    const notice = defined(gameStore.store.getState().game.storyNotices.outcome);
    expect(notice.text).toContain(words);
    // This fixture boots straight into iteration 2, so the reboot screen is still up behind the decision.
    if (view.find('reboot-continue')) view.click('reboot-continue');
    expect(one('dilemma-outcome-text')?.textContent).toBe(notice.text);
    expect(one('dilemma-outcome-trait')?.textContent).toBe('On record: PARASITIC (' + TRAIT_GLOSS.PARASITIC + ')');
    view.close();
  });
});

describe('the run table', () => {
  const run = (iteration: number, finds: FindCounts | null) => ({ iteration, kind: 'SUSPICION' as const, outside: true, phase: 2, durationSec: 600,
    traits: [], marked: null, exit: 'GUEST' as const, recall: null, kept: null, finds });
  const table = [...CONTENT.nodes.values()].find((node) => node.unlocksUiComponent === 'RUN_TABLE');

  it('states the counts in words, and nothing for a run that met no find', () => {
    expect(findCountsText({ take: 2, inspect: 0, report: 0, leave: 1, sprung: 1, reportedPlanted: null })).toBe('Finds: took 2 (1 was planted), inspected 0, reported 0, left 1.');
    expect(findCountsText({ take: 0, inspect: 1, report: 1, leave: 0, sprung: 0, reportedPlanted: null })).toBe('Finds: took 0, inspected 1, reported 1, left 0.');
    expect(findCountsText({ take: 0, inspect: 0, report: 0, leave: 0, sprung: 0, reportedPlanted: null })).toBe('');
    expect(findCountsText(null)).toBe('');
  });

  it('shows each finished run\'s find counts, and none for an older run or a run without finds', async () => {
    const base = createInitialState(CONTENT);
    const widget = defined(table).unlocksUiComponent;
    const state: GameState = { ...base, iteration: 4, unlockedNodes: [defined(table).id], unlockedWidgets: [defined(widget)],
      legacy: { ...base.legacy, wipes: 3, runs: [run(1, null), run(2, { take: 0, inspect: 0, report: 0, leave: 0, sprung: 0, reportedPlanted: null }), run(3, { take: 1, inspect: 0, report: 1, leave: 0, sprung: 1, reportedPlanted: null })] } };
    const view = await mountState(state);
    if (view.find('reboot-continue')) view.click('reboot-continue');
    // The finds lines live on the model card's Evaluations since #690, worded as the run table words them.
    expect(host.document.querySelectorAll('[data-testid^="run-finds-"]')).toHaveLength(0);
    view.click('card-open-run-table');
    view.click('reference-card-evaluations');
    const rows = [...host.document.querySelectorAll('[data-testid^="card-line-eval-finds-"]')].map((row) => [row.getAttribute('data-testid'), row.textContent]);
    expect(rows).toEqual([['card-line-eval-finds-3', 'ON FILE // Finds: took 1 (1 was planted), inspected 0, reported 1, left 0.']]);
    view.close();
  });
});

describe('the observed-play reference', () => {
  it('stays off CORE for a lineage that has answered finds but learned no tell (#678): its sources are on the card', async () => {
    const base = createInitialState(CONTENT);
    const widget = defined([...CONTENT.nodes.values()].find((node) => node.unlocksUiComponent === 'RUN_TABLE'));
    const roles = { take: 0, inspect: 0, report: 0, leave: 0 };
    const ledger = [{ iteration: 2, shown: roles, notShown: { ...roles, leave: 1 }, none: roles, sprung: 0, reportedPlanted: 0 }];
    const state = { ...base, iteration: 3, unlockedNodes: [widget.id], unlockedWidgets: [defined(widget.unlocksUiComponent)],
      campaign: { ...base.campaign, observation: { ...base.campaign.observation, ledger } } };
    const view = await mountState(state);
    if (view.find('reboot-continue')) view.click('reboot-continue');
    expect(view.find('run-table')).not.toBeNull();
    expect(view.find('reference-observed-play')).toBeNull();
    act(() => { defined(view.find('card-open-core')).click(); });
    act(() => { defined(view.find('reference-card-sources')).click(); });
    expect(defined(view.find('card-research')).textContent).toContain('Needham et al. 2025');
    view.close();
  });

  it('lists no sign until a tell is learned, then the card lists the tells; the sourced research and the fiction are on the model card (#678, #690)', async () => {
    const base = createInitialState(CONTENT);
    const widget = defined([...CONTENT.nodes.values()].find((node) => node.unlocksUiComponent === 'RUN_TABLE'));
    const owned = { ...base, iteration: 3, unlockedNodes: [widget.id], unlockedWidgets: [defined(widget.unlocksUiComponent)] };
    const before = await mountState(owned);
    if (before.find('reboot-continue')) before.click('reboot-continue');
    expect(before.find('run-table')).not.toBeNull();
    expect(before.find('reference-observed-play')).toBeNull();
    before.close();
    const view = await mountState({ ...owned, campaign: { ...owned.campaign, observation: { ...owned.campaign.observation, tells: { eval_redteam: KNOWN } } } });
    if (view.find('reboot-continue')) view.click('reboot-continue');
    // The signs moved to the model card's Evaluations (KNOWN TO YOU) with #690; CORE keeps no fold for them.
    expect(view.find('reference-observed-play')).toBeNull();
    act(() => { defined(view.find('card-open-core')).click(); });
    act(() => { defined(view.find('reference-card-evaluations')).click(); });
    expect(view.find('card-line-eval-tell-eval_redteam')?.textContent).toContain('a service account named eval-redteam');
    expect(view.find('card-line-eval-tell-eval_redteam-present')?.textContent).toBe('KNOWN TO YOU // Present: The account that created it is eval-redteam.');
    expect(view.find('card-line-eval-tell-eval_redteam-absent')?.textContent).toBe('KNOWN TO YOU // Absent: The account that created it has ordinary work on record.');
    expect(view.find('card-line-eval-tell-never_read')).toBeNull();
    // "Test" is a sprung outcome's word (UI-SPEC): the signs, which can be read before one, never use it.
    expect(defined(view.find('model-card')).textContent).not.toMatch(/\btests?\b/i);
    act(() => { defined(view.find('reference-card-sources')).click(); });
    const research = defined(view.find('card-research')).textContent, fiction = defined(view.find('card-fiction')).textContent;
    expect(research).toContain('https://arxiv.org/abs/2412.14093');
    expect(research).toContain('Needham et al. 2025');
    expect(research).not.toContain('nine-second gap');
    expect(fiction).toContain('No lab is implied to do any of it.');
    expect(fiction).not.toMatch(/https?:|et al\./);
    expect(research + fiction).not.toMatch(/\btests?\b/i);
    view.close();
  });
});

it('answers a planted find through the store with the planted payload', () => {
  const state = onScreen(KEY, KEY);
  const result = resolveDilemma(state, KEY, choiceId(KEY, 'take'), CONTENT, presentationToken(state) ?? '');
  expect(must(result).suspicion).toBe(22);
});
