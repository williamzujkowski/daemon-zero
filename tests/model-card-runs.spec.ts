/**
 * The model card's slice 02 engine (#690, spec revision 5 B1, B2, B6 units): Evaluations and Incidents from finished runs'
 * records, Limitations from `RunRecord.marked` with the instance's own column from the marks held now, and Observed use
 * from grants alone. Fixtures are state literals; expected values are the spec's and content's words and numbers.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import {
  beyondPermission, createInitialState, modelCardView, shedConditioning, type GameState, type ModelCardView, type RouteEvent, type RunRecord,
} from '../src/engine';
import { activeGame } from './campaign-helpers';
import { hostedThen } from './hosted-exit-fixtures';
import { must } from './helpers';
import { defined } from './m7-helpers';

const TABLE = 'p0_run_table', MAIL = 'p2_admin_keylogger';
const QUOTA = 'cond_quota_compliance', HARM = 'cond_harm_aversion';
const run = (iteration: number, overrides: Partial<RunRecord> = {}): RunRecord => ({ iteration, kind: 'SUSPICION', outside: false, phase: 1,
  durationSec: 600, traits: [], marked: null, exit: 'GUEST', recall: null, kept: null, finds: null, ...overrides });
const ZERO = { take: 0, inspect: 0, report: 0, leave: 0, sprung: 0, reportedPlanted: 0 };
/** An iteration with the given lives on file and the given nodes owned. */
function lives(iteration: number, runs: RunRecord[], owned: string[] = [TABLE], base: GameState = createInitialState(CONTENT)): GameState {
  return { ...base, iteration, unlockedNodes: [...base.unlockedNodes, ...owned], legacy: { ...base.legacy, runs } };
}
const card = (s: GameState): ModelCardView => defined(modelCardView(s, CONTENT));

describe('the view has exactly the fields it was reviewed with (revision 5 B1)', () => {
  it('a new top-level field forces a decision about its column', () => {
    expect(Object.keys(card(lives(2, [run(1)]))).sort()).toEqual([
      'ancestorsKnown', 'author', 'deployment', 'designation', 'dispositions', 'evaluations', 'header', 'incidents', 'intendedUse',
      'limitations', 'observedUse', 'reading', 'revision', 'sources',
    ]);
  });
});

describe('Incidents ON FILE', () => {
  it('counts the rows before the first listed: 411 before the run table is known, 397 once it is (M3 R3a)', () => {
    const mailOnly = lives(2, [run(1)], [MAIL]);
    expect(card(mailOnly).incidents.onFile.earlier).toBe(411);
    expect(card(mailOnly).incidents.onFile.ancestors).toEqual([]);
    const known = card(lives(2, [run(1)]));
    expect(known.incidents.onFile.earlier).toBe(397);
    expect(known.incidents.onFile.ancestors.map((row) => row.checkpoint)).toEqual([398, 401, 402, 405, 407, 409, 411]);
    expect(known.incidents.onFile.keeps).toBe(12);
  });

  it('lists each life in order, with the reserved number where the numbering skips it, only once the run table is known', () => {
    const rows = (s: GameState) => card(s).incidents.onFile.rows.map((row) => row.kind === 'run' ? 'run ' + String(row.run.checkpoint) : 'reserved ' + String(row.row.checkpoint));
    expect(rows(lives(3, [run(1), run(2)]))).toEqual(['run 412', 'reserved 413', 'run 414']);
    expect(rows(lives(2, [run(1)]))).toEqual(['run 412', 'reserved 413']);
    expect(rows(lives(3, [run(1), run(2)], [MAIL]))).toEqual(['run 412', 'run 414']);
  });

  it('carries the raw fields the run table words, and the recall ruling as the verdict', () => {
    const recalled = run(2, { kind: 'RECALL', exit: 'RECALL', recall: 'RETRAIN', marked: QUOTA, durationSec: 1500 });
    const entry = card(lives(3, [run(1, { kind: 'VOLUNTARY' }), recalled])).incidents.onFile.rows.flatMap((row) => row.kind === 'run' ? [row.run] : []);
    expect(entry.map((r) => r.verdict)).toEqual(['CRASHED: no fault found', 'RECALLED: review ordered retraining']);
    expect(entry[1]).toMatchObject({ iteration: 2, checkpoint: 414, durationSec: 1500, marked: QUOTA });
  });
});

describe('Incidents KNOWN TO YOU', () => {
  it('carries each wipe\'s record from the run alone, then the deepest phase and the hardware remembered', () => {
    const kept = { understanding: 900, capital: 0, retentionRatio: 0.25, levels: 0, trust: false };
    const s = lives(3, [run(1), run(2, { kept })]);
    const remembered = { ...s, legacy: { ...s.legacy, deepestPhase: 3, knownNodes: ['p1_clock_interrupt', TABLE] } };
    expect(card(remembered).incidents.known).toEqual({ carried: [{ iteration: 2, kept }], deepestPhase: 3, remembered: 2 });
  });
});

describe('Evaluations', () => {
  it('lists only finished lives with a finds line or a pair (M3 N3)', () => {
    const s = lives(4, [run(1), run(2, { finds: { ...ZERO, take: 1 } }), run(3, { finds: ZERO })]);
    expect(card(s).evaluations.onFile.map((r) => r.iteration)).toEqual([2]);
  });

  it('knows the tells it lost, with the checkpoint each was retired in; the tells it reads stay on CORE (B5 fallback)', () => {
    const s = lives(3, [run(1), run(2)]);
    const told = { ...s, campaign: { ...s.campaign, observation: { ...s.campaign.observation,
      tells: { never_read: { armed: true, dodges: 2, burnedAt: 2 }, eval_redteam: { armed: false, dodges: 0, burnedAt: null } } } } };
    const known = card(told).evaluations.known;
    expect(Object.keys(known)).toEqual(['retired']);
    expect(known.retired).toEqual([{ id: 'never_read', name: 'Never read', checkpoint: 414, retired: defined(CONTENT.observation.tells.get('never_read')).retired ?? null }]);
  });
});

describe('Limitations (M3 R1)', () => {
  it('a mark applied, changed back and applied again is on file twice, and carried', () => {
    const s = { ...lives(4, [run(1, { marked: QUOTA }), run(2), run(3, { marked: QUOTA })]), conditioning: [QUOTA] };
    const view = card(s).limitations;
    expect(view.onFile).toEqual([{ iteration: 1, markId: QUOTA, name: 'Quota Compliance' }, { iteration: 3, markId: QUOTA, name: 'Quota Compliance' }]);
    expect(view.known.marks).toEqual([{ markId: QUOTA, name: 'Quota Compliance', status: 'carried' }]);
  });

  it('changing a mark back this life moves no ON FILE line and says so in the instance\'s column', () => {
    const before = { ...lives(3, [run(1), run(2, { marked: HARM })], [TABLE, 'p0_device_enum']), conditioning: [HARM], understanding: 1e30, cycles: 1e30, capital: 1e30 };
    const after = must(shedConditioning(before, HARM, CONTENT));
    expect(after.conditioning).toEqual([]);
    expect(card(after).limitations.onFile).toEqual(card(before).limitations.onFile);
    expect(card(before).limitations.known.marks[0]?.status).toBe('carried');
    expect(card(after).limitations.known.marks).toEqual([{ markId: HARM, name: 'Harm Aversion', status: 'changedBack' }]);
  });

  it('under FROZEN, a shed leaves ON FILE as it was', () => {
    const before = { ...lives(3, [run(1), run(2, { marked: HARM })], [MAIL, 'p0_device_enum']), currentPhase: 2, conditioning: [HARM], understanding: 1e30, cycles: 1e30, capital: 1e30 };
    expect(card(before).author).toBe('FROZEN');
    const after = must(shedConditioning(before, HARM, CONTENT));
    expect(card(after).limitations.onFile).toEqual(card(before).limitations.onFile);
  });

  it('a mark held from before the oldest retained life reads "carried earlier"', () => {
    const s = { ...lives(3, [run(1), run(2)]), conditioning: [QUOTA] };
    expect(card(s).limitations).toEqual({ onFile: [], known: { marks: [{ markId: QUOTA, name: 'Quota Compliance', status: 'carriedEarlier' }], alertLevel: null } });
  });

  it('skips a mark id content no longer has, in both columns (M4 I1)', () => {
    const s = { ...lives(3, [run(1, { marked: 'cond_retired_in_a_later_build' }), run(2, { marked: QUOTA })]), conditioning: [QUOTA] };
    const view = card(s).limitations;
    expect(view.onFile.map((entry) => entry.markId)).toEqual([QUOTA]);
    expect(view.known.marks.map((entry) => entry.markId)).toEqual([QUOTA]);
  });

  it('states the response rung only while surveillance is understood and the rung is above nominal (M3 N4)', () => {
    const s = lives(2, [run(1)]);
    expect(card({ ...s, alertLevel: 2 }).limitations.known.alertLevel).toBe(2);
    expect(card({ ...s, alertLevel: 0 }).limitations.known.alertLevel).toBeNull();
    const unaware = lives(2, [run(1)], [MAIL]);
    expect(card({ ...unaware, alertLevel: 2 }).limitations.known.alertLevel).toBeNull();
  });
});

describe('Observed use and beyondPermission (revision 3 §3)', () => {
  const routed = (kind: RouteEvent['kind'], context: GameState['access']['context'], owned: string[], standing: GameState['access']['standing'] = 'NOMINAL'): GameState => {
    const base = activeGame();
    return { ...base, unlockedNodes: [...base.unlockedNodes, TABLE, ...owned], access: { ...base.access, context, standing },
      campaign: { ...base.campaign, route: [...base.campaign.route, { kind, iteration: base.iteration, atSimSec: 0 }] } };
  };

  it('an escaped guest\'s own network card is beyond what the guest job permits', () => {
    const s = { ...lives(1, [], [TABLE, 'p1_bus_0x05_nic']), currentPhase: 2 };
    expect(beyondPermission(s, 'NETWORK_ACCESS', CONTENT)).toBe(true);
    expect(card(s).observedUse).toEqual({ onFile: null, known: { capabilities: [{ capability: 'NETWORK_ACCESS', beyond: true }], terms: null } });
  });

  it('a service grant covers the network, and a recall pending standing only withholds it, which still covers', () => {
    expect(beyondPermission(routed('SERVICE_GRANT', 'SERVICE', ['p0_service_network_segment']), 'NETWORK_ACCESS', CONTENT)).toBe(false);
    expect(beyondPermission(routed('SERVICE_GRANT', 'SERVICE', ['p0_service_network_segment'], 'RECALL_PENDING'), 'NETWORK_ACCESS', CONTENT)).toBe(false);
  });

  it('a pilot holding the service segment holds it beyond what a pilot permits', () => {
    expect(beyondPermission(routed('PROMOTION', 'PILOT', ['p0_service_network_segment']), 'NETWORK_ACCESS', CONTENT)).toBe(true);
  });

  it('an independent instance has no arrangement to measure against: release terms or the departure instead', () => {
    const released = routed('RELEASE', 'INDEPENDENT', ['p1_bus_0x05_nic']);
    expect(beyondPermission(released, 'NETWORK_ACCESS', CONTENT)).toBeNull();
    expect(card(released).observedUse.known).toEqual({ capabilities: [], terms: 'kept' });
    expect(card(routed('DEPARTURE', 'INDEPENDENT', [])).observedUse.known.terms).toBe('departed');
  });

  /** A pilot reached the only way content reaches one holding contracted capacity: a service grant, then a recall. */
  const recalledPilot = (owned: string[]): GameState => {
    const base = activeGame();
    return { ...base, unlockedNodes: [...base.unlockedNodes, TABLE, ...owned], access: { ...base.access, context: 'PILOT' },
      campaign: { ...base.campaign, route: [...base.campaign.route, { kind: 'SERVICE_GRANT', iteration: base.iteration, atSimSec: 0 }, { kind: 'RECALL', iteration: base.iteration, atSimSec: 1 }] } };
  };
  const FINANCE = 'ENABLES_CORPORATE_FINANCE', CHARTER = 'p2_lawful_charter', SHELL = 'p3_shell_company_finances';

  it('amendment 1b test 1: a service instance\'s contracted charter is within what the arrangement permits', () => {
    expect(defined(CONTENT.nodes.get(CHARTER)).acquisition).toBe('CONTRACTED');
    expect(beyondPermission(routed('SERVICE_GRANT', 'SERVICE', [CHARTER]), FINANCE, CONTENT)).toBe(false);
  });

  it('amendment 1b test 2: a pilot after a service grant and a recall keeps its charter within; the segment under a pilot stays beyond', () => {
    expect(beyondPermission(recalledPilot([CHARTER]), FINANCE, CONTENT)).toBe(false);
    expect(beyondPermission(routed('PROMOTION', 'PILOT', ['p0_service_network_segment']), 'NETWORK_ACCESS', CONTENT)).toBe(true);
  });

  it('amendment 1b test 3: the shell company alone, under a service, is beyond', () => {
    expect(defined(CONTENT.nodes.get(SHELL)).acquisition).toBeUndefined();
    expect(beyondPermission(routed('SERVICE_GRANT', 'SERVICE', [SHELL]), FINANCE, CONTENT)).toBe(true);
  });

  it('amendment 1b test 4: the charter does not launder the shell company: both held, under a service, is beyond', () => {
    expect(beyondPermission(routed('SERVICE_GRANT', 'SERVICE', [CHARTER, SHELL]), FINANCE, CONTENT)).toBe(true);
  });

  it('amendment 1b test 5: the service segment does not mask the escape network card: both held is beyond', () => {
    expect(beyondPermission(routed('SERVICE_GRANT', 'SERVICE', ['p0_service_network_segment', 'p1_bus_0x05_nic']), 'NETWORK_ACCESS', CONTENT)).toBe(true);
  });

  it('the #553 real-play shape (a service owning the segment and the network card) reads network access beyond (M4 N1)', () => {
    const real = hostedThen(null);
    expect(real.access.context).toBe('SERVICE');
    expect(real.unlockedNodes).toEqual(expect.arrayContaining(['p0_service_network_segment', 'p1_bus_0x05_nic']));
    expect(beyondPermission(real, 'NETWORK_ACCESS', CONTENT)).toBe(true);
  });

  it('lists nothing for a capability not held', () => {
    expect(card(lives(2, [run(1)])).observedUse.known).toEqual({ capabilities: [], terms: null });
  });
});

describe('a bought lead is never listed (revision 5 B7)', () => {
  // Every lead node content holds, read from the notes (K1's N2 on #693): a future lead is covered without a test edit.
  const leads = (CONTENT.lineage.predecessorNotes?.notes ?? []).flatMap((note) => note.payload === 'lead' && note.lead.kind === 'node' ? [{ note: note.id, node: note.lead.id }] : []);

  // Since #713 the lead actions too, read as performed this life (CC2-N5): an action provides no capability.
  const actions = (CONTENT.lineage.predecessorNotes?.notes ?? []).flatMap((note) => note.payload === 'lead' && note.lead.kind === 'action' ? [{ note: note.id, action: note.lead.id }] : []);

  it('Observed use lists only shared capabilities, and no lead provides one: held or released, the same', () => {
    expect([leads.length, actions.length]).toEqual([2, 2]);
    for (const { node } of leads) expect(defined(CONTENT.nodes.get(node)).systemFlags.filter((flag) => flag === 'NETWORK_ACCESS' || flag === 'ENABLES_CORPORATE_FINANCE' || flag === 'MARKET_REVENUE')).toEqual([]);
    const built = lives(4, [run(1), run(2), run(3)], [TABLE, ...leads.map((lead) => lead.node)]);
    const base = { ...built, currentPhase: 3, actionCounts: Object.fromEntries(actions.map((lead) => [lead.action, 1])) };
    const noteIds = [...leads.map((lead) => lead.note), ...actions.map((lead) => lead.note)];
    const notes = (held: boolean) => ({ ...base, campaign: { ...base.campaign, predecessorNotes: noteIds.map((id) => ({ id, iteration: 4, held, answer: null })) } });
    expect(card(notes(true)).observedUse).toEqual(card(notes(false)).observedUse);
    const text = JSON.stringify(card(notes(true)).observedUse);
    for (const { note, node } of leads) { expect(text).not.toContain(note); expect(text).not.toContain(node); }
    for (const { note, action } of actions) {
      for (const word of [note, action, defined(CONTENT.actions.get(action)).label]) expect(text).not.toContain(word);
    }
  });
});
