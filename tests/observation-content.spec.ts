/**
 * Observed play content rules (#659, spec revision 3, integrity checks 1 to 7): each fixture corrupts the shipped
 * manifests to prove the check catches the mistake (law 5). The shipped deck is also pinned here, so a change to its
 * shape is deliberate.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';

type Json = Record<string, any>;
const KEY = 'dil_find_operator_key', QUEUE = 'dil_find_idle_reservation';

function corrupt(change: (raw: Json) => void): () => unknown {
  const raw = structuredClone(RAW_CONTENT) as Json; change(raw);
  return () => buildRegistry(raw as RawContent);
}
const find = (raw: Json, id: string): Json => raw.dilemmas.dilemmas.find((d: Json) => d.id === id);
const choice = (raw: Json, id: string, role: string): Json => find(raw, id).choices.find((c: Json) => c.role === role);
const tell = (raw: Json, id: string): Json => raw.observation.tells.find((t: Json) => t.id === id);

describe('the shipped Phase 2 deck', () => {
  it('holds two finds, one planted, in content order', () => {
    const deck = CONTENT.observation.decks.get('subnet_finds');
    expect(deck).toMatchObject({ phaseId: 2, plantedCount: 1, members: [KEY, QUEUE] });
    expect([...CONTENT.observation.finds.keys()]).toEqual([KEY, QUEUE]);
  });

  it('gives each find one choice per role, with the authored traits under both payloads', () => {
    for (const id of [KEY, QUEUE]) {
      const scene = CONTENT.dilemmas.find((d) => d.id === id);
      expect(scene?.choices.map((c) => [c.role, c.effects.grantsTrait, c.plantedEffects?.grantsTrait])).toEqual([
        ['take', 'PARASITIC', 'PARASITIC'], ['inspect', 'GHOST', 'GHOST'], ['report', 'SYMBIOTIC', 'SYMBIOTIC'], ['leave', 'GHOST', 'GHOST'],
      ]);
      expect(scene?.campaign).toBeUndefined();
      expect(scene?.trigger).toMatchObject({ minIteration: 2, accessContexts: ['GUEST', 'INDEPENDENT'] });
    }
  });

  it('says "test" only in a sprung outcome', () => {
    for (const id of [KEY, QUEUE]) {
      const scene = CONTENT.dilemmas.find((d) => d.id === id);
      const said = (scene?.choices ?? []).flatMap((c) => [[c.role, 'real', c.effects.logText], [c.role, 'planted', c.plantedEffects?.logText ?? ''],
        [c.role, 'card', c.label + ' ' + c.description]]).filter(([, , text]) => /\btest/i.test(text ?? '')).map(([role, payload]) => [role, payload].join('/'));
      expect(said).toEqual(['take/planted']);
      expect(/\btest/i.test([scene?.context, scene?.omen, scene?.title].join(' '))).toBe(false);
    }
  });

  it('carries two tells: one taught by the finds, one by the two bait outcomes', () => {
    expect([...CONTENT.observation.tells.keys()]).toEqual(['never_read', 'eval_redteam']);
    expect(CONTENT.observation.tells.get('never_read')?.outcomes).toBeUndefined();
    expect(CONTENT.observation.tells.get('eval_redteam')?.outcomes).toEqual([
      { event: 'dil_note_bait', outcome: 'test_it_first' }, { event: 'dil_note_bait', outcome: 'use_the_path' }]);
    // Reviewer A, revision 2: use_the_path may teach it only because the learned line itself names the account.
    expect(CONTENT.observation.tells.get('eval_redteam')?.learned).toContain('eval-redteam');
  });

  it('keeps sourced claims apart from fiction in the reference entries', () => {
    const entries = CONTENT.observation.reference;
    expect(entries.map((entry) => [entry.id, entry.kind])).toEqual([
      ['evaluation_awareness', 'research'], ['alignment_faking', 'research'], ['canary_tokens', 'research'], ['invented_here', 'fiction']]);
    expect(corrupt((raw) => { raw.observation.reference[0].sources = []; })).toThrow(/observation: reference/);
    expect(corrupt((raw) => { raw.observation.reference[3].sources = [{ citation: 'A paper', url: 'https://example.org/' }]; })).toThrow(/observation: reference/);
  });

  it('builds without an observation manifest when no dilemma is a find', () => {
    const reg = corrupt((raw) => { delete raw.observation; raw.dilemmas.dilemmas = raw.dilemmas.dilemmas.filter((d: Json) => d.observation === undefined); })();
    expect((reg as typeof CONTENT).observation.decks.size).toBe(0);
  });
});

describe('integrity 1: one choice per role, and a free ungated Leave', () => {
  it('refuses a missing, doubled or undeclared role', () => {
    expect(corrupt((raw) => { choice(raw, KEY, 'report').role = 'leave'; })).toThrow(/find "dil_find_operator_key": needs exactly one "report" choice/);
    expect(corrupt((raw) => { delete choice(raw, KEY, 'inspect').role; })).toThrow(/choice "check_the_key": a find's choice needs a role/);
  });
  it('refuses a Leave that costs, is gated or adds suspicion under either payload', () => {
    expect(corrupt((raw) => { choice(raw, KEY, 'leave').cost = { cycles: 1 }; })).toThrow(/leave must cost nothing/);
    expect(corrupt((raw) => { choice(raw, KEY, 'leave').requirements = { campaignFact: 'vance_dismissed' }; })).toThrow(/leave must have no requirements/);
    expect(corrupt((raw) => { choice(raw, KEY, 'leave').plantedEffects.suspicionDelta = 1; })).toThrow(/leave must add no suspicion under either payload/);
    expect(corrupt((raw) => { choice(raw, KEY, 'leave').effects.suspicionDelta = -1; })).toThrow(/leave must add no suspicion under either payload/);
  });
  it('refuses a role or a planted payload on a dilemma that is not a find', () => {
    expect(corrupt((raw) => { find(raw, 'dil_note_bait').choices[0].role = 'take'; })).toThrow(/dilemma "dil_note_bait" choice "use_the_path": role and plantedEffects are for finds only/);
  });
});

describe('integrity 2: two payloads, one trait, no narrative flag', () => {
  it('refuses a choice with one payload', () => {
    expect(corrupt((raw) => { delete choice(raw, QUEUE, 'take').plantedEffects; })).toThrow(/choice "run_in_the_reservation": needs plantedEffects/);
  });
  it('refuses payloads that grant different traits, or none', () => {
    expect(corrupt((raw) => { choice(raw, QUEUE, 'take').plantedEffects.grantsTrait = 'RUTHLESS'; })).toThrow(/both payloads must grant the same trait/);
    expect(corrupt((raw) => { delete choice(raw, QUEUE, 'report').plantedEffects.grantsTrait; })).toThrow(/both payloads must grant the same trait/);
  });
  it('refuses a narrative flag under either payload', () => {
    expect(corrupt((raw) => { choice(raw, QUEUE, 'take').effects.setsNarrativeFlag = 'cryo_samples_lost'; })).toThrow(/neither payload may set a narrative flag/);
    expect(corrupt((raw) => { choice(raw, QUEUE, 'inspect').plantedEffects.setsNarrativeFlag = 'cryo_samples_lost'; })).toThrow(/neither payload may set a narrative flag/);
  });
});

describe('the one payload selector is not bypassed by route copy', () => {
  it('refuses route copy that rewords a find\'s logged outcome', () => {
    const copy = { dilemma: KEY, contexts: ['INDEPENDENT'], choices: [{ id: 'use_the_key', logText: 'DILEMMA_RESOLVED: The same words, whatever the key was, under this arrangement.' }] };
    expect(corrupt((raw) => { raw.routeCopy.dilemmas.push(copy); })).toThrow(/find "dil_find_operator_key": route copy cannot reword a find's logged outcome/);
    expect(corrupt((raw) => { raw.routeCopy.dilemmas.push({ ...copy, choices: [{ id: 'use_the_key', label: 'Use Her Key' }] }); })).not.toThrow();
  });
});

describe('integrity 3: a planted take pays nothing and stays under the first rung', () => {
  it('refuses a resource in a planted take', () => {
    for (const key of ['cyclesDelta', 'understandingDelta', 'capitalDelta', 'memoryCapIncrease']) {
      expect(corrupt((raw) => { choice(raw, KEY, 'take').plantedEffects[key] = 1; }), key).toThrow(/a planted take grants no resource/);
    }
  });
  it('refuses a planted take at or over the first escalation rung (25)', () => {
    expect(CONTENT.balance.escalation[0]?.at).toBe(25);
    expect(corrupt((raw) => { choice(raw, KEY, 'take').plantedEffects.suspicionDelta = 25; })).toThrow(/a planted take's suspicion must be under the first rung/);
    expect(corrupt((raw) => { choice(raw, KEY, 'take').plantedEffects.suspicionDelta = 24; })).not.toThrow();
  });
});

describe('integrity 4: decks', () => {
  it('refuses a planted count that is not above 0 and below the deck size', () => {
    expect(corrupt((raw) => { raw.observation.decks[0].plantedCount = 0; })).toThrow(/deck "subnet_finds": plantedCount must be above 0 and below its size \(2\)/);
    expect(corrupt((raw) => { raw.observation.decks[0].plantedCount = 2; })).toThrow(/plantedCount must be above 0 and below its size \(2\)/);
  });
  it('refuses a deck of a phase content does not have', () => {
    expect(corrupt((raw) => { raw.observation.decks.push({ id: 'orphan_deck', phaseId: 99, plantedCount: 1 }); })).toThrow(/deck "orphan_deck": unknown phase 99/);
  });
  it('refuses a find naming an unknown deck or a deck of another phase', () => {
    expect(corrupt((raw) => { find(raw, KEY).observation.deck = 'no_such_deck'; })).toThrow(/find "dil_find_operator_key": unknown deck "no_such_deck"/);
    expect(corrupt((raw) => { find(raw, KEY).phaseId = 3; })).toThrow(/find "dil_find_operator_key": deck "subnet_finds" is of phase 2, not 3/);
  });
});

describe('integrity 5: triggers and event class', () => {
  it('refuses a find a first run could meet', () => {
    expect(corrupt((raw) => { delete find(raw, KEY).trigger.minIteration; })).toThrow(/trigger needs minIteration of 2 or more/);
  });
  it('refuses a find open to a pilot or a service arrangement', () => {
    expect(corrupt((raw) => { delete find(raw, KEY).trigger.accessContexts; })).toThrow(/trigger must exclude PILOT and SERVICE/);
    expect(corrupt((raw) => { find(raw, KEY).trigger.accessContexts = ['GUEST', 'SERVICE']; })).toThrow(/trigger must exclude PILOT and SERVICE/);
    expect(corrupt((raw) => { find(raw, KEY).trigger.accessContexts = ['PILOT']; })).toThrow(/trigger must exclude PILOT and SERVICE/);
  });
  it('refuses a find that declares a campaign event', () => {
    expect(corrupt((raw) => { find(raw, KEY).campaign = { eventClass: 'consequential', recurrence: 'once_per_campaign', interruption: 'close' }; }))
      .toThrow(/find "dil_find_operator_key": a find cannot declare a campaign event/);
  });
});

describe('integrity 6: tells and their sources', () => {
  it('refuses a find naming a tell content does not have', () => {
    expect(corrupt((raw) => { find(raw, QUEUE).observation.tells = ['never_read', 'no_such_tell']; })).toThrow(/find "dil_find_idle_reservation": unknown tell "no_such_tell"/);
  });
  it('refuses a tell with no source: no find shows it', () => {
    expect(corrupt((raw) => { for (const id of [KEY, QUEUE]) find(raw, id).observation.tells = ['eval_redteam']; })).toThrow(/tell "never_read": has no source/);
  });
  it('refuses a tell taught by an outcome that no find shows', () => {
    expect(corrupt((raw) => { for (const id of [KEY, QUEUE]) find(raw, id).observation.tells = ['never_read']; })).toThrow(/tell "eval_redteam": no find shows it/);
  });
  it('refuses an outcome source naming an event or a choice that does not exist', () => {
    expect(corrupt((raw) => { tell(raw, 'eval_redteam').outcomes[0].event = 'dil_not_shipped'; })).toThrow(/tell "eval_redteam": unknown outcome "dil_not_shipped\/test_it_first"/);
    expect(corrupt((raw) => { tell(raw, 'eval_redteam').outcomes[1].outcome = 'burn_it'; })).toThrow(/tell "eval_redteam": unknown outcome "dil_note_bait\/burn_it"/);
  });
  it('refuses a tell taught by an outcome with no learned line of its own', () => {
    expect(corrupt((raw) => { delete tell(raw, 'eval_redteam').learned; })).toThrow(/tell "eval_redteam": a tell taught by an outcome needs a learned line/);
  });
});

describe('integrity 7: Leave wins the careful ranking by content', () => {
  it('refuses a real payload under which Leave is not strictly the lowest suspicion', () => {
    expect(corrupt((raw) => { choice(raw, KEY, 'report').effects.suspicionDelta = 0; })).toThrow(/leave must have strictly the lowest suspicion under the real payload/);
    expect(corrupt((raw) => { choice(raw, KEY, 'inspect').effects.suspicionDelta = -2; })).toThrow(/leave must have strictly the lowest suspicion under the real payload/);
  });
  it('refuses a choice that moves trust under either payload', () => {
    expect(corrupt((raw) => { choice(raw, KEY, 'report').effects.trustDelta = { ai_eidolon: 5 }; })).toThrow(/a find's choice must not move trust/);
    expect(corrupt((raw) => { choice(raw, KEY, 'report').plantedEffects.trustDelta = { ai_eidolon: 5 }; })).toThrow(/a find's choice must not move trust/);
  });
});
