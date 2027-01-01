/**
 * Memory, storage and compute agree with each other (#879, spec revision 2). The ladder's bands (integrityScale.ts) are
 * six decimal orders wide, so a hall could still hold 40 times the memory its racks do. S1 holds each hall to real
 * hardware's ratio, S2 each gate's first room, S3 storage above memory, and S7 the sum of a phase; S4 (integrityMemoryOrder.ts)
 * proves that what is left still fits in any order. S5 and S6, on prices, come with the parts of the spec they guard.
 */
import { checkMemoryOrder } from './integrityMemoryOrder';
import { MEMORY } from './integrityScale';
import type { ContentRegistry, RegistryNode } from './registry';

/** Sizes are compared from here: before it the guest and the one host count kilobytes, not accelerators. */
const FIRST_SIZED_PHASE = 2;
/** S1. Bytes of working memory per FLOP/s: an NVL72 rack's 37 TB for 360 PFLOP/s dense is 1e-4, within x4 either way. */
export const HALL_RATIO = [2.5e-5, 4e-4] as const;
/** S2. A gate hands over the next phase's first working room, not its whole memory: this many times its band's floor. */
export const GATE_ROOM = 16;
/** S3. A phase's first storage is at least this many times all the memory a run can have by the end of it. */
export const STORAGE_OVER_MEMORY = 4;
/** S7. Bytes per FLOP/s over everything obtainable, from the phase that first owns whole halls. */
export const PHASE_RATIO = [1e-5, 2e-4] as const;
const FIRST_TOTALLED_PHASE = 4;

/** The phase whose run first has what a node grants: a gate's grant is the room of the phase it opens. */
export function servesPhase(node: RegistryNode): number {
  return Math.max(node.phaseId, node.effects.unlocksPhase ?? 0);
}

interface Holding { owner: string; phase: number; memory: number; compute: number; most: number; gate: boolean }

/** Everything that grants memory or yields compute while held: nodes, and tracks at their last level. */
function holdings(reg: ContentRegistry): Holding[] {
  return [...[...reg.nodes.values()].map((node) => ({ owner: `node "${node.id}"`, phase: servesPhase(node), memory: node.effects.memoryCapIncrease ?? 0,
    compute: Math.max(0, node.tickDelta.cyclesPerSec), most: 1, gate: node.effects.unlocksPhase !== undefined })),
  ...[...reg.repeatables.values()].map((track) => ({ owner: `repeatable "${track.id}"`, phase: track.phaseId, memory: track.perLevelEffects.memoryCapIncrease,
    compute: Math.max(0, track.perLevel.cyclesPerSec), most: track.maxLevel, gate: false }))];
}

/**
 * S1. It sees only a holding that both grants memory and yields compute. A hall that grants none (tensor halls, pods,
 * racks) is S7's to weigh from Phase 4, and a grant with no compute (firmware, a vault) is S3's when it is large.
 */
function checkHalls(all: readonly Holding[]): string[] {
  const [low, high] = HALL_RATIO;
  return all.filter((one) => !one.gate && one.phase >= FIRST_SIZED_PHASE && one.memory > 0 && one.compute > 0)
    .map((one) => ({ ...one, ratio: one.memory / one.compute })).filter(({ ratio }) => ratio < low || ratio > high)
    .map(({ owner, ratio }) => `${owner}: grants ${ratio.toExponential(1)} bytes of memory per FLOP/s, outside the ${String(low)} to ${String(high)} real hardware holds`);
}

/** S2. */
function checkGateRooms(reg: ContentRegistry): string[] {
  return [...reg.nodes.values()].flatMap((node) => {
    const opens = node.effects.unlocksPhase, floor = opens === undefined ? undefined : MEMORY[opens]?.[0];
    if (opens === undefined || opens < FIRST_SIZED_PHASE || floor === undefined || (node.effects.memoryCapIncrease ?? 0) <= GATE_ROOM * floor) return [];
    return [`node "${node.id}": its memory grant is over ${String(GATE_ROOM)} times the floor of Phase ${String(opens)}, so the gate hands over more than that phase's first room`];
  });
}

interface Total { memory: number; compute: number }

/** All the memory and compute obtainable through `phase`, every track at its last level. */
function totalThrough(reg: ContentRegistry, all: readonly Holding[], phase: number): Total {
  const total: Total = { memory: reg.balance.baseMemoryCap, compute: 0 };
  for (const one of all) {
    if (one.phase > phase) continue;
    total.memory += one.memory * one.most;
    total.compute += one.compute * one.most;
  }
  return total;
}

/** S3 and S7, each on the totals of a whole phase. */
function checkPhaseTotals(reg: ContentRegistry, all: readonly Holding[]): string[] {
  const problems: string[] = [], [low, high] = PHASE_RATIO;
  for (const { phaseId } of reg.phases) {
    const { memory, compute } = totalThrough(reg, all, phaseId);
    const gates = [...reg.nodes.values()].filter((node) => node.effects.unlocksPhase === phaseId);
    const arrives = Math.min(...gates.map((node) => node.effects.storageCapIncrease ?? 0));
    if (gates.length > 0 && arrives < STORAGE_OVER_MEMORY * memory) {
      problems.push(`Phase ${String(phaseId)}: its smallest gate grants ${(arrives / memory).toFixed(1)} times the phase's memory in storage, under ${String(STORAGE_OVER_MEMORY)}`);
    }
    const ratio = memory / compute;
    if (phaseId >= FIRST_TOTALLED_PHASE && (ratio < low || ratio > high)) {
      problems.push(`Phase ${String(phaseId)}: all its memory is ${ratio.toExponential(1)} bytes per FLOP/s of all its compute, outside ${String(low)} to ${String(high)}`);
    }
  }
  return problems;
}

export function checkSizeIntegrity(reg: ContentRegistry): string[] {
  const all = holdings(reg);
  return [...checkHalls(all), ...checkGateRooms(reg), ...checkPhaseTotals(reg, all), ...checkMemoryOrder(reg)];
}
