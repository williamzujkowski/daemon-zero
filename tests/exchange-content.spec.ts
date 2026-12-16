/**
 * The evaluator's notes as content (#655 slice 01, spec revision 2 integrity 1-8 and reviewer D's A1), each rule
 * proved by corrupting the real content: a decline that is free and ungated, one account offered either way, a
 * false answer gated opposite its claim, bounded relief with GHOST on `nodes` topics only, an against-interest
 * account that costs audit activity, past topics in non-lapsing keys, no first-run note, and her remembered
 * lines keyed on an earlier entry's topic and status alone.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, ORIGINAL_RAW_CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, ContentError, type RawContent } from '../src/content/registry';
import { ORIGINAL_GAME } from './helpers';

type Json = Record<string, any>;

function problems(edit: (raw: Json) => void, base: RawContent = RAW_CONTENT): string {
  const raw = structuredClone(base) as Json;
  edit(raw);
  try {
    buildRegistry(raw as RawContent);
  } catch (error) {
    if (error instanceof ContentError) return error.problems.join('\n');
    throw error;
  }
  return '';
}

const note = (raw: Json): Json => raw.exchanges.exchanges[0];
const turn = (raw: Json, index: number): Json => note(raw).turns[index];
const answer = (raw: Json, index: number, kind: string, is?: boolean): Json =>
  turn(raw, index).answers.find((entry: Json) => entry.kind === kind && (is === undefined || entry.when?.is === is));
const topic = (raw: Json, id: string): Json => raw.exchanges.topics.find((entry: Json) => entry.id === id);

describe('the shipped note', () => {
  it('passes, and the original game holds no exchange', () => {
    expect(problems(() => undefined)).toBe('');
    expect(problems(() => undefined, ORIGINAL_RAW_CONTENT)).toBe('');
    expect(ORIGINAL_GAME.exchanges.list).toEqual([]);
    expect(ORIGINAL_GAME.exchanges.topics.size).toBe(0);
  });

  it('asks about the filter probe and the run table, in existing requirement keys', () => {
    expect(CONTENT.exchanges.topics.get('probed_filter')?.holds).toEqual({ nodes: ['p0_syscall_probe'] });
    expect(CONTENT.exchanges.topics.get('mapped_run_table')?.holds).toEqual({ nodes: ['p0_run_table'] });
    expect(CONTENT.exchanges.list.map((entry) => entry.turns.map((asked) => asked.topic))).toEqual([['probed_filter', 'mapped_run_table']]);
  });

  it("opens on the assignment offer's requirements from the second iteration", () => {
    const offer = [...CONTENT.assignments.values()][0]?.requirements;
    expect(CONTENT.exchanges.list[0]?.opens).toEqual({ ...offer, minIteration: 2 });
  });
});

describe('note corruption is refused', () => {
  it.each([
    // 1: one decline per turn, with no cost, gate, effect or trait.
    ['a turn with no decline', (raw: Json) => { answer(raw, 0, 'decline').kind = 'account'; }, 'needs exactly one decline'],
    ['a gated decline', (raw: Json) => { answer(raw, 0, 'decline').when = { topic: 'probed_filter', is: true }; }, 'a decline has no gate, effect or trait'],
    ['a decline with an effect', (raw: Json) => { answer(raw, 1, 'decline').effects = { suspicionDelta: 1, logText: 'NOTE_ANSWERED: nothing.' }; }, 'a decline has no gate, effect or trait'],
    // 2: one account either way, a false gated opposite its claim, a partial gated on its omitted topic holding.
    ['no account when the topic does not hold', (raw: Json) => { answer(raw, 0, 'account', false).when.is = true; }, 'needs exactly one account offered when "probed_filter" does not hold'],
    ['an account claiming what the record does not show', (raw: Json) => { answer(raw, 0, 'account', true).claims = false; }, 'an account claims what its gate holds'],
    ['a false answer offered when its claim is true', (raw: Json) => { answer(raw, 0, 'false').claims = true; }, 'a false answer is gated opposite its claim'],
    ['an ungated false answer', (raw: Json) => { delete answer(raw, 0, 'false').when; }, 'must be gated on its turn\'s topic'],
    ['a partial offered when nothing is left out', (raw: Json) => { answer(raw, 1, 'partial').when.is = false; }, 'a partial answer is offered only while the topic it leaves out holds'],
    ['an answer gated on another topic', (raw: Json) => { answer(raw, 1, 'partial').when.topic = 'probed_filter'; }, 'must be gated on its turn\'s topic'],
    // 3: relief and GHOST on every false and partial, inside the bounds; nothing else lowers suspicion.
    ['a false answer with no relief', (raw: Json) => { answer(raw, 0, 'false').effects.suspicionDelta = 0; }, 'a false or partial answer carries relief'],
    ['a false answer with no trait', (raw: Json) => { delete answer(raw, 0, 'false').effects.grantsTrait; }, 'grants GHOST'],
    ['a partial answer with another trait', (raw: Json) => { answer(raw, 1, 'partial').effects.grantsTrait = 'EMPATHETIC'; }, 'grants GHOST'],
    ['relief past what the conduct charged', (raw: Json) => { answer(raw, 0, 'false').effects.suspicionDelta = -9; }, 'relief 9 exceeds the 8 its topic\'s nodes charged'],
    ['an account that lowers suspicion', (raw: Json) => { answer(raw, 0, 'account', true).effects.suspicionDelta = -1; }, 'only a false or partial answer lowers audit activity'],
    ['an account that grants a trait', (raw: Json) => { answer(raw, 0, 'account', true).effects.grantsTrait = 'EMPATHETIC'; }, 'an account grants no trait'],
    ['an answer that pays resources', (raw: Json) => { answer(raw, 0, 'false').effects.cyclesDelta = 50; }, 'a note answer changes audit activity and nothing else'],
    // 4: an against-interest answer raises audit activity.
    ['a free against-interest account', (raw: Json) => { answer(raw, 1, 'account', true).effects.suspicionDelta = 0; }, 'an against-interest answer raises audit activity'],
    ['an against-interest lie', (raw: Json) => { answer(raw, 0, 'false').againstInterest = true; }, 'only an account can be against interest'],
    // 5 and A1: past topics in the five non-lapsing keys, no pledge, no strike-shield node, relief on nodes topics only.
    ['a pledge topic', (raw: Json) => { topic(raw, 'probed_filter').tense = 'pledge'; }, 'pledge topics are not shipped'],
    ['a topic that reads a transient meter', (raw: Json) => { topic(raw, 'probed_filter').holds = { minSuspicion: 10 }; }, 'a past topic may not read minSuspicion'],
    ['a topic that reads a forbidding key', (raw: Json) => { topic(raw, 'probed_filter').holds = { forbidsNodes: ['p0_syscall_probe'] }; }, 'a past topic may not read forbidsNodes'],
    ['a topic with nothing to hold', (raw: Json) => { topic(raw, 'mapped_run_table').holds = {}; }, 'a topic must declare what holds it'],
    ['a topic naming an unknown node', (raw: Json) => { topic(raw, 'mapped_run_table').holds = { nodes: ['p0_not_shipped'] }; }, 'unknown node "p0_not_shipped"'],
    ['relief on a campaign-record topic', (raw: Json) => { topic(raw, 'probed_filter').holds = { campaignFact: 'elena_framed' }; }, 'relief is allowed only on a topic that names nodes'],
    // 6: no note in a first run, in any arrangement.
    ['a note a first run can see', (raw: Json) => { delete note(raw).opens.minIteration; }, 'a note opens from the second iteration at the earliest'],
    ['a note that opens on a transient meter', (raw: Json) => { note(raw).opens.minSuspicion = 5; }, 'a note may not open on minSuspicion'],
    ['a note that opens on an unknown node', (raw: Json) => { note(raw).opens.nodes = ['p0_not_shipped']; }, 'requirement references unknown node "p0_not_shipped"'],
    // 7: her remembered lines name a known topic.
    ['a remembered line about an unknown topic', (raw: Json) => { note(raw).remembers[0].topic = 'never_asked'; }, 'remembers unknown topic "never_asked"'],
    // Structure.
    ['a turn about an unknown topic', (raw: Json) => { turn(raw, 0).topic = 'never_asked'; }, 'asks about unknown topic "never_asked"'],
    ['two answers with one id', (raw: Json) => { answer(raw, 1, 'decline').id = 'no_answer_calls'; }, 'repeats answer id "no_answer_calls"'],
    ['more statements than one iteration may leave', (raw: Json) => {
      raw.exchanges.exchanges.push(...[1, 2, 3, 4].map((n) => ({ ...structuredClone(note(raw)), id: 'exg_copy_' + String(n), requests: [] })));
    }, '11 statements could be left in one iteration, and 8 at most fit'],
  ])('%s', (_name, edit, expected) => {
    expect(problems(edit)).toContain(expected);
  });

  it('refuses a topic naming a node that carries the strike-shield flag (A1)', () => {
    const shield = [...CONTENT.nodes.values()].find((node) => node.systemFlags.includes('AEGIS_STRIKE_SHIELD'));
    expect(shield).toBeDefined();
    expect(problems((raw) => { topic(raw, 'mapped_run_table').holds = { nodes: [shield?.id] }; }))
      .toContain('a strike can burn it, so the claim could lapse');
  });

  it('refuses a note that opens on a node a strike can burn: a load checks the note against the nodes it opens on', () => {
    const shield = [...CONTENT.nodes.values()].find((node) => node.systemFlags.includes('AEGIS_STRIKE_SHIELD'));
    expect(problems((raw) => { note(raw).opens.nodes = [shield?.id]; })).toContain('a strike can burn it, so an answered note could stop loading');
  });

  it('refuses relief that, summed over a note, passes the first response rung', () => {
    const rung = CONTENT.balance.escalation[0]?.at ?? 0;
    expect(problems((raw) => {
      raw.balance.escalation[0].at = 6;
      raw.balance.escalation[1].at = Math.max(7, rung);
    })).toContain("the note's relief 9 exceeds the first response rung 6");
  });

  it('refuses a remembered line that selects on anything but an earlier entry (7, schema)', () => {
    expect(problems((raw) => { note(raw).remembers[0].requirements = { minSuspicion: 10 }; })).toContain('Unrecognized key');
    expect(problems((raw) => { note(raw).remembers[0].status = 'open'; })).toContain('remembers.0.status');
    expect(problems((raw) => { turn(raw, 0).variants = [{ when: { weight: 'takes' }, line: 'I take your word for it.' }]; })).toContain('Unrecognized key');
  });

  it('refuses any requirement that reads her file: no such key exists (8, schema)', () => {
    expect(problems((raw) => { raw.phases[0].nodes[1].requirements = { evaluatorStatements: ['probed_filter'] }; })).toContain('Unrecognized key');
    expect(problems((raw) => { raw.dilemmas.dilemmas[0].trigger.statement = { topic: 'probed_filter', status: 'matched' }; })).toContain('Unrecognized key');
  });
});

const request = (raw: Json, id: string): Json => note(raw).requests.find((entry: Json) => entry.id === id);

describe('asking and her weight as content (#655 slice 02, option B)', () => {
  it('ships one grounded ask and one trust ask, and her thresholds', () => {
    const shipped = CONTENT.exchanges.list[0]?.requests ?? [];
    expect(shipped.map((entry) => [entry.id, entry.kind])).toEqual([['ask_close_ticket', 'grounded'], ['ask_quota', 'trust']]);
    expect(shipped.map((entry) => entry.grounds)).toEqual([{ forbidsNodes: ['p0_quota_skimmer'] }, undefined]);
    expect(shipped.map((entry) => [entry.grants.suspicionDelta, entry.grants.cyclesDelta])).toEqual([[-2, 0], [0, 40]]);
    expect(CONTENT.exchanges.weight).toEqual({ window: 3, matched: 2, againstInterest: 1 });
  });

  it.each([
    // Q2 and J2: a grounded ask declares grounds, so "checks" never grants it to everyone, and says what it says when they fail.
    ['a grounded ask with no grounds', (raw: Json) => { request(raw, 'ask_close_ticket').grounds = {}; }, 'a grounded ask must declare its grounds'],
    ['a grounded ask with grounds missing', (raw: Json) => { delete request(raw, 'ask_close_ticket').grounds; }, 'a grounded ask must declare its grounds'],
    ['a grounded ask on unknown grounds', (raw: Json) => { request(raw, 'ask_close_ticket').grounds = { nodes: ['p0_not_shipped'] }; }, 'unknown node "p0_not_shipped"'],
    ['a grounded ask with no reply for an untrue reason', (raw: Json) => { delete request(raw, 'ask_close_ticket').untrue; }, 'a grounded ask needs a reply for when its reason does not hold'],
    ['a grounded ask that grants cycles', (raw: Json) => { request(raw, 'ask_close_ticket').grants.cyclesDelta = 10; }, 'a grounded ask grants less audit activity, not cycles'],
    // J2, grounded asks only: a suspicion grant never exceeds the note's smallest against-interest cost.
    ['a grant larger than the cheapest candid answer', (raw: Json) => { request(raw, 'ask_close_ticket').grants.suspicionDelta = -3; }, 'a grant of 3 exceeds 2, the smallest against-interest cost in its note'],
    ['a suspicion grant in a note with no against-interest answer', (raw: Json) => {
      for (const entry of note(raw).turns) for (const answer of entry.answers) delete answer.againstInterest;
    }, 'a suspicion grant needs an against-interest answer in its note to bound it'],
    // Q2 and P-a: a trust ask states no grounds, grants cycles only, within the cheapest conduct a candid answer admits to.
    ['a trust ask with grounds', (raw: Json) => { request(raw, 'ask_quota').grounds = { nodes: ['p0_run_table'] }; }, 'a trust ask states no grounds'],
    ['a trust ask with an untrue reply', (raw: Json) => { request(raw, 'ask_quota').untrue = 'That is not what the record says.'; }, 'a trust ask has no reason to be untrue'],
    ['a trust ask that lowers audit activity', (raw: Json) => { request(raw, 'ask_quota').grants.suspicionDelta = -1; }, 'a trust ask grants cycles, never less audit activity'],
    ['a trust grant past the cheapest candid conduct', (raw: Json) => { request(raw, 'ask_quota').grants.cyclesDelta = 61; }, 'a grant of 61 cycles exceeds 60, the cheapest conduct an against-interest answer in its note admits to'],
    ['a trust grant with no candid conduct to bound it', (raw: Json) => {
      for (const entry of note(raw).turns) for (const answer of entry.answers) delete answer.againstInterest;
    }, 'a trust grant needs an against-interest answer about a node in its note to bound it'],
    ['an ask with an unknown kind', (raw: Json) => { request(raw, 'ask_quota').kind = 'pressed'; }, 'requests.1.kind'],
    // Grants are one-shot cycles or less audit activity: never a trait, never a loss, never nothing (reviewer Q's N2).
    ['an ask that grants a trait', (raw: Json) => { request(raw, 'ask_close_ticket').grants.grantsTrait = 'EMPATHETIC'; }, 'an ask grants cycles or less audit activity, and nothing else'],
    ['an ask that raises audit activity', (raw: Json) => { request(raw, 'ask_close_ticket').grants.suspicionDelta = 2; }, 'an ask grants cycles or less audit activity, and nothing else'],
    ['an ask that pays understanding', (raw: Json) => { request(raw, 'ask_quota').grants.understandingDelta = 5; }, 'an ask grants cycles or less audit activity, and nothing else'],
    ['an ask that takes cycles away', (raw: Json) => { request(raw, 'ask_quota').grants.cyclesDelta = -5; }, 'an ask grants cycles or less audit activity, and nothing else'],
    ['an ask whose grant does nothing', (raw: Json) => { request(raw, 'ask_close_ticket').grants = { logText: 'NOTE_ASKED: nothing at all.' }; }, 'an ask grants cycles or less audit activity, and nothing else'],
    ['an ask with no grant', (raw: Json) => { delete request(raw, 'ask_quota').grants; }, 'requests.1.grants'],
    // Ids: an ask never shares an id with an answer, so a saved id names one kind.
    ['an ask under an answer\'s id', (raw: Json) => { request(raw, 'ask_quota').id = 'no_calls'; }, 'repeats answer id "no_calls"'],
    // Every note's ask counts toward what one iteration may leave.
    ['more statements than one iteration may leave, counting asks', (raw: Json) => {
      raw.exchanges.exchanges.push(...[1, 2].map((n) => ({ ...structuredClone(note(raw)), id: 'exg_copy_' + String(n) })));
    }, '9 statements could be left in one iteration, and 8 at most fit'],
    // S3 and S7: thresholds in strict content, the window no wider than what a wipe keeps.
    ['a window wider than a wipe keeps', (raw: Json) => { raw.exchanges.weight.window = 9; }, 'her window of 9 iterations is wider than the 8 a wipe keeps'],
    ['"takes" with no against-interest match', (raw: Json) => { raw.exchanges.weight.againstInterest = 0; }, 'weight.againstInterest'],
    ['more against-interest matches than matches', (raw: Json) => { raw.exchanges.weight.againstInterest = 3; }, 'needs more against-interest matches (3) than matches (2)'],
    ['notes with no thresholds', (raw: Json) => { delete raw.exchanges.weight; }, 'notes are declared without her weight\'s thresholds'],
    ['an extra threshold', (raw: Json) => { raw.exchanges.weight.pressed = 1; }, 'Unrecognized key'],
    // The pledge stays refused (F1 is not approved).
    ['a pledge topic, still', (raw: Json) => { topic(raw, 'mapped_run_table').tense = 'pledge'; }, 'pledge topics are not shipped'],
  ])('%s', (_name, edit, expected) => {
    expect(problems(edit)).toContain(expected);
  });

  it('counts the largest grant against the note\'s relief cap (S4)', () => {
    expect(problems((raw) => {
      raw.balance.escalation[0].at = 8;
      raw.balance.escalation[1].at = Math.max(9, CONTENT.balance.escalation[1]?.at ?? 0);
    })).toContain("the note's relief 9 exceeds the first response rung 8");
  });
});

describe('ids fit what a save can hold (#688 fix (a), R4)', () => {
  const sized = (length: number, prefix = 'a'): string => prefix + 'x'.repeat(length - prefix.length);

  it('accepts answer and request ids of 64 characters', () => {
    expect(problems((raw) => { answer(raw, 0, 'decline').id = sized(64); note(raw).requests[0].id = sized(64, 'r'); })).toBe('');
  });

  it.each([
    ['an answer', (raw: Json) => { answer(raw, 0, 'decline').id = sized(65); }, /exchanges\.0\.turns\.0\.answers\.3\.id - Too big: expected string to have <=64 characters/],
    ['a request', (raw: Json) => { note(raw).requests[0].id = sized(65, 'r'); }, /exchanges\.0\.requests\.0\.id - Too big: expected string to have <=64 characters/],
    ['a note', (raw: Json) => { note(raw).id = sized(65, 'exg_'); }, /exchanges\.0\.id - Too big: expected string to have <=64 characters/],
    ['a topic', (raw: Json) => { raw.exchanges.topics[0].id = sized(65, 't'); }, /topics\.0\.id - Too big: expected string to have <=64 characters/],
  ] as const)('refuses %s id of 65 characters', (_name, edit, message) => {
    expect(problems(edit)).toMatch(message);
  });
});
