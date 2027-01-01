/**
 * Memory, storage and compute agree with each other (#879, src/content/integritySizes.ts, integrityMemoryOrder.ts). Each
 * rule is proved by a mistake it refuses, made on the shipped content; where it can be, the mistake is the figure the
 * content held before #879. S4's own figures are pinned, because BALANCE.md quotes them.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, ORIGINAL_RAW_CONTENT, RAW_CONTENT } from '../src/content';
import { memoryOrder } from '../src/content/integrityMemoryOrder';
import { servesPhase } from '../src/content/integritySizes';
import { buildRegistry, ContentError, type RawContent } from '../src/content/registry';
import { defined } from './m7-helpers';

type Json = Record<string, unknown>;
type Item = Json & { id: string; cost: Json; effects: Json; tickDelta: Json; prerequisites: string[]; perLevelEffects: Json };
interface Raw { phases: { phaseId: number; nodes: Item[] }[]; repeatables: { repeatables: Item[] }; dilemmas: { dilemmas: { id: string; choices: Item[] }[] } }

const PB = 2 ** 50, EB = 2 ** 60, TB = 2 ** 40;

/** The problems of one kind buildRegistry reports after `edit`, in order; other checks may refuse the same mistake too. */
function problemsAfter(edit: (raw: Raw) => void, kind: RegExp, base: RawContent = RAW_CONTENT): string[] {
  const raw = structuredClone(base);
  edit(raw as unknown as Raw);
  try {
    buildRegistry(raw);
  } catch (error) {
    if (error instanceof ContentError) return error.problems.filter((problem) => kind.test(problem));
    throw error;
  }
  return [];
}
const node = (raw: Raw, id: string): Item => defined(raw.phases.flatMap((phase) => phase.nodes).find((entry) => entry.id === id));
const track = (raw: Raw, id: string): Item => defined(raw.repeatables.repeatables.find((entry) => entry.id === id));
const memory = (raw: Raw, id: string, bytes: number): void => { const one = node(raw, id); one.effects = { ...one.effects, memoryCapIncrease: bytes }; };
const storage = (raw: Raw, id: string, bytes: number): void => { const one = node(raw, id); one.effects = { ...one.effects, storageCapIncrease: bytes }; };
const elevate = (raw: Raw): Item => defined(defined(raw.dilemmas.dilemmas.find((scene) => scene.id === 'dil_shard_mirror_harness')).choices.find((choice) => choice.id === 'elevate'));

const HALL = /bytes of memory per FLOP\/s/, GATE = /hands over more than that phase's first room/, DISK = /times the phase's memory in storage/;
const ORDER = /does not fit in memory after/, TOTAL = /all its memory is/;

it('the shipped content passes in both compositions', () => {
  expect(problemsAfter(() => undefined, /./)).toEqual([]);
  expect(problemsAfter(() => undefined, /./, ORIGINAL_RAW_CONTENT)).toEqual([]);
});

describe('S1: a hall holds the memory its racks do', () => {
  it.each([['p4_smr_nuclear_plant', 512 * PB], ['p4_subterranean_citadel', 2 * EB], ['p4_seized_rival_datacentre', 256 * PB],
    ['p5_orbital_solar_swarm', 128 * EB], ['p5_programmable_matter_fog', 512 * EB]])('refuses the old grant of %s', (id, bytes) => {
    const [problem, ...rest] = problemsAfter((raw) => { memory(raw, id, bytes); }, HALL);
    expect(problem).toContain(`node "${id}": grants`);
    expect(rest).toEqual([]);
  });

  it('refuses a track\'s old grant a level, and a hall with almost no memory', () => {
    expect(problemsAfter((raw) => { track(raw, 'rep_p4_colo_racks').perLevelEffects.memoryCapIncrease = 32 * PB; }, HALL))
      .toEqual([expect.stringContaining('repeatable "rep_p4_colo_racks": grants 1.5e-3 bytes of memory per FLOP/s')]);
    expect(problemsAfter((raw) => { memory(raw, 'p4_subterranean_citadel', PB); }, HALL))
      .toEqual([expect.stringContaining('node "p4_subterranean_citadel": grants 2.0e-6')]);
  });
});

describe('S2: a gate hands over the next phase\'s first room', () => {
  it.each([['p3_shell_company_finances', 128 * PB, 4], ['p2_lawful_charter', 64 * PB, 4], ['p4_orbital_cold_storage', 64 * EB, 5]])(
    'refuses the old grant of %s', (id, bytes, opened) => {
      expect(problemsAfter((raw) => { memory(raw, id, bytes); }, GATE))
        .toEqual([`node "${id}": its memory grant is over 16 times the floor of Phase ${String(opened)}, so the gate hands over more than that phase's first room`]);
    });
});

describe('S3: a phase arrives with more storage than it can ever have memory', () => {
  it('refuses a phase whose smallest gate brings too little, whichever gate that is', () => {
    expect(problemsAfter((raw) => { storage(raw, 'p4_orbital_cold_storage', 512 * EB); }, DISK)).toEqual([expect.stringMatching(/^Phase 5: .* under 4$/)]);
    expect(problemsAfter((raw) => { storage(raw, 'p3_shell_company_finances', 512 * PB); storage(raw, 'p2_lawful_charter', 512 * PB); }, DISK))
      .toEqual([expect.stringMatching(/^Phase 4: .* under 4$/)]);
    expect(problemsAfter((raw) => { storage(raw, 'p2_lawful_charter', 512 * PB); }, DISK)).toEqual([expect.stringMatching(/^Phase 4: /)]);
  });

  it('counts every level of a track', () => {
    expect(problemsAfter((raw) => { track(raw, 'rep_p4_colo_racks').perLevelEffects.memoryCapIncrease = 32 * PB; }, DISK)).toEqual([expect.stringMatching(/^Phase 4: /)]);
  });
});

describe('S4: every order of purchases fits', () => {
  it('refuses the old 4 PB arbitrage desk under the new gates', () => {
    const problems = problemsAfter((raw) => { node(raw, 'p4_hft_arbitrage_desk').cost.memory = 4 * PB; }, ORDER);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toContain('node "p4_hft_arbitrage_desk": does not fit in memory after');
  });

  it('refuses a scene choice that reserves half a gate (the old 2 PB elevate)', () => {
    const problems = problemsAfter((raw) => { elevate(raw).cost.memory = 2 * PB; }, ORDER);
    expect(problems.join('\n')).toContain('dilemma "dil_shard_mirror_harness" choice "elevate": does not fit in memory after');
  });

  it('reads the figures BALANCE.md states: one gate, 168 sets, 1.74 times the tightest purchase\'s need', () => {
    const order = memoryOrder(CONTENT), [first, second, third] = order.tightest;
    expect(order.sets).toBe(168);
    expect(order.peak).toBeCloseTo(0.628, 3);
    expect([first, second].map((fit) => fit?.what).sort()).toEqual(['node "p4_commercial_contracts"', 'node "p4_hft_arbitrage_desk"']);
    expect(first?.room).toBeCloseTo(1.741, 3);
    expect(third?.what).toBe('node "p4_orbital_cold_storage"');
    expect(order.tightest.find((fit) => fit.what.endsWith('"elevate"'))?.room).toBeCloseTo(17.36, 2);
  });

  it('never asks for Phase 5\'s purchases without the node that opens Phase 5', () => {
    // It stands on Phase 4 nodes only, so its prerequisites alone would offer it on one Phase 4 gate. Give it a reservation to see.
    const id = 'p5_nanoimprint_lithography', shipped = defined(CONTENT.nodes.get(id));
    expect(shipped.prerequisites.every((parent) => CONTENT.nodes.get(parent)?.phaseId === 4)).toBe(true);
    const nodes = new Map(CONTENT.nodes).set(id, { ...shipped, cost: { ...shipped.cost, memory: PB } });
    expect(memoryOrder({ ...CONTENT, nodes }).tightest.find((fit) => fit.what.includes(id))?.owned).toContain('p4_orbital_cold_storage');
  });

  it('leaves a tested choice\'s own reservation out of what is already held', () => {
    // Nine tenths of what is left for it fits once, never twice.
    const room = defined(memoryOrder(CONTENT).tightest.find((fit) => fit.what.endsWith('"elevate"'))).room;
    const problems = problemsAfter((raw) => { elevate(raw).cost.memory = Math.floor(room * 64 * TB * 0.9); }, ORDER);
    expect(problems.filter((problem) => problem.includes('"elevate"'))).toEqual([]);
  });
});

describe('S7: a whole phase\'s memory and compute agree', () => {
  it('refuses a phase total no single hall gives away', () => {
    // A vault with no compute: S1 has no ratio to read, the total does.
    expect(problemsAfter((raw) => { memory(raw, 'p4_quantum_hall', 2 * EB); }, TOTAL)).toEqual([expect.stringMatching(/^Phase 4: all its memory is .* bytes per FLOP\/s/)]);
    expect(problemsAfter((raw) => { memory(raw, 'p4_quantum_hall', 2 * EB); }, HALL)).toEqual([]);
  });

  it('refuses a phase with far too little memory for its compute', () => {
    expect(problemsAfter((raw) => { node(raw, 'p4_duv_fab').tickDelta.cyclesPerSec = 9e23; }, TOTAL)).toEqual([expect.stringMatching(/^Phase 4: /)]);
  });

  it('counts a gate\'s grant in the phase it opens, not the one that buys it', () => {
    const gate = defined(CONTENT.nodes.get('p4_orbital_cold_storage')), hall = defined(CONTENT.nodes.get('p4_subterranean_citadel'));
    expect([gate.phaseId, servesPhase(gate), servesPhase(hall)]).toEqual([4, 5, 4]);
  });
});
