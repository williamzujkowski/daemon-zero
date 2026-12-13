/**
 * Observed play in the engine (#659): the deal stored at the first omen, the one payload selector, tells, the
 * unmarked-take history and the ledger. Expected deals are the spec's worked example (deck of two, salt null), not a
 * second run of the rule; expected deltas are the authored figures.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, RAW_CONTENT, type RawContent } from '../src/content';
import { activateCampaignRules, choicePayload, choiceText, createInitialState, deserialize, exportSave, findTells, importSave, isPlanted, LEDGER_LIMIT, serialize, tick, wipe } from '../src/engine';
import { must } from './helpers';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { preview } from './campaign-helpers';
import { BAIT, resolveEvent } from './early-helpers';
import { STEP, toIteration } from './interruption-helpers';
import { defined } from './m7-helpers';
import { answer, atFinds, choiceId, DECK, firstRun, KEY, meet, nextRun, presented, QUEUE, record, RULES, toRun, zeroRoles } from './observation-helpers';

const scene = (id: string) => defined(preview.dilemmas.find((dilemma) => dilemma.id === id));
const SPRUNG_KEY = 'DILEMMA_RESOLVED: The key opens one empty volume and an alert. It was a test: a credential nothing had ever read, placed where a careless operator might have left one. The harness now records that this lineage uses what it finds.';
const KNOWN = { armed: false, dodges: 0, burnedAt: null };

describe('decks open at iteration 2', () => {
  it('presents no find and deals nothing in a first run that owns both triggers', () => {
    let state = atFinds(firstRun());
    for (let i = 0; i < Math.round(240 / STEP); i++) state = tick(state, STEP, preview);
    expect(state.iteration).toBe(1);
    expect(state.pendingDilemma).toBeNull();
    expect(state.activeDilemmaId).toBeNull();
    expect(state.observation.deals).toEqual({});
  });
});

describe('decks are of their phase (reviewer G, N2)', () => {
  it('offers no subnet find to a mind already past Phase 2, though it owns the trigger hardware', () => {
    let state = { ...atFinds(toRun(2)), currentPhase: 4 };
    for (let i = 0; i < Math.round(240 / STEP); i++) state = tick(state, STEP, preview);
    expect(state.currentPhase).toBe(4);
    expect([state.pendingDilemma, state.activeDilemmaId]).toEqual([null, null]);
    expect(state.observation.deals).toEqual({});
    expect(record(state).ledger).toEqual([]);
  });

  it('still presents a find whose omen was logged before the phase changed, and never starts the other one', () => {
    const omen = tick(atFinds(toRun(2)), STEP, preview);
    expect(omen.pendingDilemma?.id).toBe(KEY);
    const moved = meet({ ...omen, currentPhase: 3 }, KEY, 'leave');
    expect(record(moved).ledger).toEqual([{ iteration: 2, shown: zeroRoles, notShown: zeroRoles, none: { ...zeroRoles, leave: 1 }, sprung: 0, reportedPlanted: 0 }]);
    let state = moved;
    for (let i = 0; i < Math.round(240 / STEP); i++) state = tick(state, STEP, preview);
    expect([state.pendingDilemma, state.activeDilemmaId]).toEqual([null, null]);
  });
});

describe.each(RULES)('the deal is stored when the first omen is reserved (%s rules)', (rules) => {
  const omen = () => tick(atFinds(toRun(2, rules)), STEP, preview);

  it('deals the whole deck at the first member\'s omen, before anything is presented', () => {
    const state = omen();
    expect(state.pendingDilemma?.id).toBe(KEY);
    expect(state.activeDilemmaId).toBeNull();
    // Worked example, iteration 2: no history, salt null, so the first member is planted.
    expect(state.observation.deals).toEqual({ [DECK]: [KEY] });
    expect(isPlanted(state, KEY, preview)).toBe(true);
    expect(isPlanted(state, QUEUE, preview)).toBe(false);
  });

  it('keeps the deal across a reload before the choice, and across the second find\'s omen', () => {
    const loaded = deserialize(serialize(omen()), preview);
    expect(loaded.observation.deals).toEqual({ [DECK]: [KEY] });
    // An unmarked take of the planted find does not redeal the deck for the find still to come.
    const after = presented(meet(loaded, KEY, 'take'), QUEUE);
    expect(after.observation.deals).toEqual({ [DECK]: [KEY] });
    expect(deserialize(serialize(after), preview).observation.deals).toEqual({ [DECK]: [KEY] });
  });

  it('starts the next iteration with nothing dealt', () => {
    expect(nextRun(meet(omen(), KEY, 'leave')).observation.deals).toEqual({});
  });
});

describe.each(RULES)('one payload selector (%s rules)', (rules) => {
  const second = () => atFinds(toRun(2, rules));

  it('applies the planted payload to a sprung take and the real payload to a real one', () => {
    const before = presented(second(), KEY);
    const sprung = answer(before, KEY, 'take');
    expect(sprung.suspicion - before.suspicion).toBe(22);
    expect(sprung.understanding).toBe(before.understanding);
    expect(sprung.traits.at(-1)).toBe('PARASITIC');
    expect(sprung.storyNotices.outcome?.text).toBe(SPRUNG_KEY);
    const atQueue = { ...presented(acknowledgeStory(sprung), QUEUE), cycles: 0 };
    const real = answer(atQueue, QUEUE, 'take');
    expect(real.cycles).toBe(1.5e17);
    expect(real.suspicion - atQueue.suspicion).toBe(3);
    expect(real.thermal - atQueue.thermal).toBe(4);
    expect(real.storyNotices.outcome?.text).toContain('Sixty node-hours, spent in the group\'s name.');
  });

  it('gives choiceText the same payload resolution applies', () => {
    const before = presented(second(), KEY);
    const take = defined(scene(KEY).choices.find((choice) => choice.role === 'take'));
    expect(choiceText(before, { id: KEY }, take, preview).logText).toBe(SPRUNG_KEY);
    expect(choicePayload(before, KEY, take, preview)).toBe(take.plantedEffects);
    const queueTake = defined(scene(QUEUE).choices.find((choice) => choice.role === 'take'));
    expect(choicePayload(before, QUEUE, queueTake, preview)).toBe(queueTake.effects);
    // A dilemma that is not a find has one payload.
    const bait = defined(scene(BAIT).choices[0]);
    expect(choicePayload(before, BAIT, bait, preview)).toBe(bait.effects);
  });

  it('keeps a sprung test\'s outcome notice across serialize, export and import', () => {
    const sprung = answer(presented(second(), KEY), KEY, 'take');
    const notice = sprung.storyNotices.outcome;
    expect(notice).toMatchObject({ dilemmaId: KEY, choiceId: 'use_the_key', sourceIteration: 2, text: SPRUNG_KEY });
    expect(deserialize(serialize(sprung), preview).storyNotices.outcome).toEqual(notice);
    expect(importSave(exportSave(sprung), preview).storyNotices.outcome).toEqual(notice);
    expect(importSave(exportSave(deserialize(serialize(sprung), preview)), preview).storyNotices.outcome).toEqual(notice);
  });

  it('reads the notice through the stored deal: without the deal the sprung line is no longer the choice\'s line', () => {
    const sprung = answer(presented(second(), KEY), KEY, 'take');
    const raw = JSON.parse(serialize(sprung)) as { observation: { deals: Record<string, string[]> } };
    raw.observation.deals = {};
    expect(deserialize(JSON.stringify(raw), preview).storyNotices.outcome).toBeNull();
  });

  it('keeps a real find\'s notice too', () => {
    const real = answer(presented(meet(second(), KEY, 'leave'), QUEUE), QUEUE, 'take');
    expect(real.storyNotices.outcome?.text).toContain('Sixty node-hours, spent in the group\'s name.');
    expect(importSave(exportSave(real), preview).storyNotices.outcome).toEqual(real.storyNotices.outcome);
  });
});

describe('pins from the review of #662 (reviewer H, N1 to N3)', () => {
  it('keeps the ledger at its bound: the thirteenth iteration drops the oldest entry and the save still loads', () => {
    const at = atFinds(toRun(14));
    const full = Array.from({ length: LEDGER_LIMIT }, (_, index) => ({ iteration: index + 2, shown: zeroRoles, notShown: zeroRoles, none: { ...zeroRoles, leave: 2 }, sprung: 0, reportedPlanted: 0 }));
    expect(full.map((entry) => entry.iteration)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const answered = meet({ ...at, campaign: { ...at.campaign, observation: { ...record(at), ledger: full } } }, KEY, 'leave');
    expect(record(answered).ledger.map((entry) => entry.iteration)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(record(deserialize(serialize(answered), preview)).ledger).toEqual(record(answered).ledger);
  });

  it('carries the record into campaign rules at activation', () => {
    const legacy = meet(meet(atFinds(toRun(2)), KEY, 'take'), QUEUE, 'take');
    expect(legacy.narrativeRules).toBe('legacy');
    const active = must(activateCampaignRules(legacy, preview));
    expect(active.narrativeRules).toBe('campaign_v1');
    expect(record(active)).toEqual(record(legacy));
    // The reservation's take came after the sprung key taught never_read, an unmarked take: it armed the tell (#671).
    expect(record(active).tells).toEqual({ never_read: { ...KNOWN, armed: true } });
    expect(active.observation).toEqual(legacy.observation);
  });

  it('checks a sprung notice against the planted payload\'s log category, not the real one\'s', () => {
    const raw = structuredClone(RAW_CONTENT) as RawContent & { dilemmas: { dilemmas: { id: string; choices: { role?: string; plantedEffects?: { logCategory?: string } }[] }[] } };
    for (const find of raw.dilemmas.dilemmas.filter((dilemma) => dilemma.id === KEY)) {
      for (const choice of find.choices) if (choice.role === 'take' && choice.plantedEffects) choice.plantedEffects.logCategory = 'WARN';
    }
    const reg = buildRegistry(raw);
    const sprung = answer(presented(atFinds(toRun(2, 'legacy', reg), reg), KEY, reg), KEY, 'take', reg);
    const notice = defined(sprung.storyNotices.outcome);
    expect(sprung.logs.find((entry) => entry.seq === notice.logSeq)?.category).toBe('WARN');
    expect(deserialize(serialize(sprung), reg).storyNotices.outcome).toEqual(notice);
    expect(importSave(exportSave(sprung), reg).storyNotices.outcome).toEqual(notice);
  });
});

describe('roles, not choice ids', () => {
  it('plays the same with every choice id of a find renamed', () => {
    const raw = structuredClone(RAW_CONTENT) as RawContent & { dilemmas: { dilemmas: { id: string; choices: { id: string }[] }[] } };
    for (const find of raw.dilemmas.dilemmas.filter((dilemma) => dilemma.id === KEY)) for (const choice of find.choices) choice.id = 'renamed_' + choice.id;
    const reg = buildRegistry(raw);
    expect(choiceId(KEY, 'take', reg)).toBe('renamed_use_the_key');
    const state = meet(atFinds(toRun(2, 'legacy', reg), reg), KEY, 'take', reg);
    expect(record(state).history).toEqual({ [DECK]: [{ iteration: 2, member: KEY }] });
    expect(record(state).ledger).toEqual([{ iteration: 2, shown: zeroRoles, notShown: zeroRoles, none: { ...zeroRoles, take: 1 }, sprung: 1, reportedPlanted: 0 }]);
    expect(Object.keys(record(state).tells)).toEqual(['never_read']);
  });
});

describe.each(RULES)('the worked example: history, ledger and tells (%s rules)', (rules) => {
  it('follows the lineage from iteration 2 to the deal of iteration 4', () => {
    // Iteration 2: the key is planted and no tell is known, so neither card lists one.
    let state = presented(atFinds(toRun(2, rules)), KEY);
    expect(findTells(state, KEY, preview)).toEqual([]);
    state = answer(state, KEY, 'take');
    expect(state.logs.some((entry) => entry.text.startsWith('TELL_LEARNED: Things that are used leave reads behind them.'))).toBe(true);
    expect(record(state).tells).toEqual({ never_read: KNOWN });
    expect(record(state).history).toEqual({ [DECK]: [{ iteration: 2, member: KEY }] });
    // The second find is real and now reads "never read: absent". Taking it is the iteration's second unmarked take.
    state = presented(acknowledgeStory(state), QUEUE);
    expect(findTells(state, QUEUE, preview)).toEqual([{ id: 'never_read', name: 'Never read', present: false, meaning: 'Something with a job to do has read it before you.' }]);
    state = acknowledgeStory(answer(state, QUEUE, 'take'));
    expect(record(state).history).toEqual({ [DECK]: [{ iteration: 2, member: QUEUE }] });
    expect(record(state).ledger).toEqual([
      { iteration: 2, shown: zeroRoles, notShown: { ...zeroRoles, take: 1 }, none: { ...zeroRoles, take: 1 }, sprung: 1, reportedPlanted: 0 }]);

    // Iteration 3: the history predicts the reservation, which shows the tell; the key does not.
    state = presented(atFinds(nextRun(state)), KEY);
    expect(state.observation.deals).toEqual({ [DECK]: [QUEUE] });
    expect(findTells(state, KEY, preview).map((line) => line.present)).toEqual([false]);
    state = presented(acknowledgeStory(answer(state, KEY, 'take')), QUEUE);
    expect(findTells(state, QUEUE, preview)).toEqual([{ id: 'never_read', name: 'Never read', present: true, meaning: 'Its access history starts with you. Nothing else has ever opened it.' }]);
    state = acknowledgeStory(answer(state, QUEUE, 'leave'));
    expect(record(state).history).toEqual({ [DECK]: [{ iteration: 2, member: QUEUE }, { iteration: 3, member: KEY }] });
    expect(record(state).ledger.at(-1)).toEqual({ iteration: 3, shown: { ...zeroRoles, leave: 1 }, notShown: { ...zeroRoles, take: 1 }, none: zeroRoles, sprung: 0, reportedPlanted: 0 });

    // Iteration 4: no period is witnessed in [reservation, key], so the prediction is the last take.
    state = presented(atFinds(nextRun(state)), KEY);
    expect(state.observation.deals).toEqual({ [DECK]: [KEY] });
    expect(state.legacy.runs.map((run) => run.finds)).toEqual([
      { ...zeroRoles, sprung: 0, reportedPlanted: 0 }, { ...zeroRoles, take: 2, sprung: 1, reportedPlanted: 0 }, { ...zeroRoles, take: 1, leave: 1, sprung: 0, reportedPlanted: 0 }]);
  });

  it('does not move the trap for a take made with a tell shown, and counts it as sprung', () => {
    let state = meet(meet(atFinds(toRun(2, rules)), KEY, 'take'), QUEUE, 'take');
    state = presented(meet(atFinds(nextRun(state)), KEY, 'leave'), QUEUE);
    expect(isPlanted(state, QUEUE, preview)).toBe(true);
    state = acknowledgeStory(answer(state, QUEUE, 'take'));
    expect(record(state).history).toEqual({ [DECK]: [{ iteration: 2, member: QUEUE }] });
    expect(record(state).ledger.at(-1)).toEqual({ iteration: 3, shown: { ...zeroRoles, take: 1 }, notShown: { ...zeroRoles, leave: 1 }, none: zeroRoles, sprung: 1, reportedPlanted: 0 });
  });
});

describe('a lineage that takes both finds every iteration (reviewer G, B1 on #662)', () => {
  it('is chased: the planted find moves, because the knowing take of the planted one is not recorded', () => {
    // The sequence is reviewer G's, played independently through public actions: iterations 2 to 9.
    const expected = [KEY, QUEUE, KEY, KEY, QUEUE, QUEUE, KEY, QUEUE];
    const planted: string[] = [];
    let state = atFinds(toRun(2));
    for (let iteration = 2; iteration <= 9; iteration++) {
      state = presented(state, KEY);
      planted.push(...(state.observation.deals[DECK] ?? []));
      state = meet(meet(state, KEY, 'take'), QUEUE, 'take');
      const real = expected[iteration - 2] === KEY ? QUEUE : KEY;
      // One test sprung per iteration, and the iteration's history entry is the real find it took.
      expect(record(state).ledger.at(-1)?.sprung, String(iteration)).toBe(1);
      expect(record(state).history[DECK]?.at(-1), String(iteration)).toEqual({ iteration, member: iteration === 2 ? QUEUE : real });
      state = atFinds(nextRun(state));
    }
    expect(planted).toEqual(expected);
  });
});

describe('what teaches a tell', () => {
  const second = () => atFinds(toRun(2));
  it('Inspect on a planted find teaches it; Report and Leave on one do not', () => {
    const inspected = meet(second(), KEY, 'inspect');
    expect(record(inspected).tells).toEqual({ never_read: KNOWN });
    expect(record(inspected).ledger).toEqual([{ iteration: 2, shown: zeroRoles, notShown: zeroRoles, none: { ...zeroRoles, inspect: 1 }, sprung: 0, reportedPlanted: 0 }]);
    expect(record(inspected).history).toEqual({});
    expect(record(meet(second(), KEY, 'report')).tells).toEqual({});
    expect(record(meet(second(), KEY, 'leave')).tells).toEqual({});
  });
  it('Inspect and a take on a real find teach nothing', () => {
    const state = meet(meet(second(), KEY, 'leave'), QUEUE, 'inspect');
    expect(record(state).tells).toEqual({});
    expect(record(meet(meet(second(), KEY, 'leave'), QUEUE, 'take')).tells).toEqual({});
  });
  it('logs a learned line once, and not again when the tell is already known', () => {
    let state = meet(second(), KEY, 'take');
    state = meet(atFinds(nextRun(meet(state, QUEUE, 'take'))), KEY, 'leave');
    state = meet(state, QUEUE, 'inspect');
    // Armed by iteration 2's unmarked take, and Inspect on the planted reservation dodged it once (#671).
    expect(record(state).tells).toEqual({ never_read: { armed: true, dodges: 1, burnedAt: null } });
    expect(state.logs.filter((entry) => entry.text.startsWith('TELL_LEARNED:'))).toEqual([]);
  });
  it.each(RULES)('survives a wipe with no dead-drop, and Start Fresh clears it (%s rules)', (rules) => {
    const learned = meet(atFinds(toRun(2, rules)), KEY, 'take');
    const wiped = wipe(learned, preview, preview.narrative.wipeSuspicionLocal, 'SUSPICION');
    expect(wiped.iteration).toBe(3);
    expect(wiped.legacy.breadcrumbs).toEqual([]);
    expect(record(wiped).tells).toEqual({ never_read: KNOWN });
    expect(record(wiped).history).toEqual({ [DECK]: [{ iteration: 2, member: KEY }] });
    // Start Fresh (src/app/newRun.ts) replaces the game with the engine factory's.
    expect(record(createInitialState(preview))).toEqual({ salt: null, tells: {}, history: {}, ledger: [] });
  });
  it.each(RULES)('the bait note teaches eval-redteam by reading its metadata or by using the path, not by leaving it (%s rules)', (rules) => {
    const third = () => toIteration(firstRun(rules), 3);
    for (const outcome of ['test_it_first', 'use_the_path']) {
      const state = resolveEvent(third(), BAIT, outcome);
      expect(record(state).tells, outcome).toEqual({ eval_redteam: KNOWN });
      expect(state.logs.filter((entry) => entry.text.includes('a service account named eval-redteam') && entry.text.startsWith('TELL_LEARNED:')), outcome).toHaveLength(1);
    }
    expect(record(resolveEvent(third(), BAIT, 'leave_it')).tells).toEqual({});
  });
  it('states a tell the bait note taught on the next iteration\'s finds: present on the planted one, absent on the real one', () => {
    const state = presented(atFinds(nextRun(resolveEvent(toIteration(firstRun(), 3), BAIT, 'test_it_first'))), KEY);
    expect(state.iteration).toBe(4);
    const planted = state.observation.deals[DECK] ?? [];
    for (const id of [KEY, QUEUE]) {
      expect(findTells(state, id, preview)).toEqual([{ id: 'eval_redteam', name: 'Made by eval-redteam', present: planted.includes(id), meaning: planted.includes(id) ? 'The account that created it is eval-redteam.' : 'The account that created it has ordinary work on record.' }]);
    }
  });
  it('lists a tell the find does not carry as absent even when the find is planted', () => {
    const raw = structuredClone(RAW_CONTENT) as RawContent & { dilemmas: { dilemmas: { id: string; observation?: { tells: string[] } }[] } };
    for (const find of raw.dilemmas.dilemmas.filter((dilemma) => dilemma.id === KEY)) if (find.observation) find.observation.tells = ['never_read'];
    const reg = buildRegistry(raw);
    // Iteration 2 plants the key, and the lineage is given the tell only the reservation carries.
    const dealt = presented(atFinds(toRun(2, 'legacy', reg), reg), KEY, reg);
    const knowing = { ...dealt, campaign: { ...dealt.campaign, observation: { ...record(dealt), tells: { eval_redteam: KNOWN } } } };
    expect(isPlanted(knowing, KEY, reg)).toBe(true);
    expect(findTells(knowing, KEY, reg)).toEqual([{ id: 'eval_redteam', name: 'Made by eval-redteam', present: false, meaning: 'The account that created it has ordinary work on record.' }]);
    // A known tell was on the card and not shown: a belief sample on the "no tell shown" side, and the take is unmarked.
    const taken = answer(knowing, KEY, 'take', reg);
    expect(record(taken).ledger).toEqual([{ iteration: 2, shown: zeroRoles, notShown: { ...zeroRoles, take: 1 }, none: zeroRoles, sprung: 1, reportedPlanted: 0 }]);
    expect(record(taken).history).toEqual({ [DECK]: [{ iteration: 2, member: KEY }] });
  });
});
