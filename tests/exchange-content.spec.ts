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
      raw.exchanges.exchanges.push(...[1, 2, 3, 4].map((n) => ({ ...structuredClone(note(raw)), id: 'exg_copy_' + String(n) })));
    }, 'one iteration could leave 8 statements at most'],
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
    })).toContain("the note's relief 7 exceeds the first response rung 6");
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
