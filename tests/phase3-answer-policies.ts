/**
 * The Phase 3 answer (#706): test-only instruments, never in SIM_POLICIES or a `make sim` gate, and the bot is unchanged. A
 * registry for a lineage that never buys weights escrow, and an observer that records, life by life, the deepest phase and
 * each lock-lowering action performed in Phase 3, decoding notes in a given order by #705's `decodeInOrder`. Since #732 it
 * also snapshots, read-only, what a life held and would keep at a forced wipe when first seen past Phase 3.
 */
import { buildRegistry, RAW_CONTENT, type ContentRegistry, type RawContent } from '../src/content';
import { previewWipe, type GameState } from '../src/engine';
import type { SimPolicy } from '../src/engine/sim/policy';
import { decodeInOrder, ownedLeads } from './notes-decoder-policies';

/** The #706 decode order, 0401 first (0409 first is #705's `ORDER_0409`): `answer0401*` and #713's `reckless0401` lineage (#654). */
export const ORDER_0401: readonly string[] = ['pn_past_the_hunter', 'pn_both_kinds'];

/** Test-copy edits on top of "no escrow": a lead node whose effects are removed, an action whose lock effect is removed. */
export interface NoEscrowEdits { leadOff?: string; lockOff?: string }

type RawNode = { id: string; insures?: { class: string }; effects?: Record<string, unknown> };
type RawAction = { id: string; effects: { aegisLockDelta?: number } };
type RawLineage = { predecessorNotes?: { keptAtWipeBy: string[] } };

/**
 * Shipped content without the node that insures Understanding (weights escrow), so it plays as a lineage that never buys it
 * (#706's `noescrow`). Nothing is built on escrow, so nothing else changes; the notes manifest stops naming the cover it no
 * longer has, as `withoutInsurance` does (#677). Unlike `withoutInsurance`, the other insuring nodes stay.
 */
export function withoutEscrow(edits: NoEscrowEdits = {}): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as RawContent & { phases: { nodes: RawNode[] }[]; actions: { actions: RawAction[] }; lineage: RawLineage };
  for (const phase of raw.phases) {
    phase.nodes = phase.nodes.filter((node) => node.insures?.class !== 'UNDERSTANDING');
    for (const node of phase.nodes) if (node.id === edits.leadOff) node.effects = {};
  }
  for (const action of raw.actions.actions) if (action.id === edits.lockOff) delete action.effects.aegisLockDelta;
  const notes = raw.lineage.predecessorNotes;
  if (notes !== undefined) notes.keptAtWipeBy = notes.keptAtWipeBy.filter((source) => source !== 'UNDERSTANDING_COVER');
  return buildRegistry(raw);
}

/** A lock-lowering action one life performed in Phase 3: seconds after boot, and the lock before and after the step. */
export interface LockAnswer { id: string; at: number; lockBefore: number; lockAfter: number }

/** One life as the observer saw it, once a simulated second. */
export interface AnswerLife {
  life: number;
  peakPhase: number;
  /** Seconds after boot when it was first seen in Phase 3, and first seen past it; null if never. */
  phase3At: number | null;
  leftPhase3At: number | null;
  /** Every action with a negative `aegisLockDelta` the policy performed while the life was in Phase 3. */
  answers: LockAnswer[];
  /** Notes held and leads owned when the life ended (or the run did). */
  held: string[];
  leads: string[];
  /**
   * The first observed state past Phase 3 (#732): the pre-step state of the step that first sets `leftPhase3At`, never the
   * last Phase 3 state, and never overwritten. Notes held, leads owned, and from one `previewWipe(s, reg, 'SUSPICION')` the
   * lead's live forced-wipe bonus and the share a forced wipe would keep, beside the floor. Null if the life never left.
   */
  atLeft: LeftPhase3 | null;
}

/** What a life held and would keep at a forced wipe when first seen past Phase 3 (#732). */
export interface LeftPhase3 { held: string[]; leads: string[]; forcedBonus: number; floor: number; share: number }

/** What a run leaves, read in the worker and sent by structured clone. */
export interface AnswerRun { wipes: number; simSeconds: number; ending: string | null; salt: number | null; lives: AnswerLife[] }


/** The lock-lowering actions `next` performed that `before` had not: read from the engine's own action counts. */
function answersIn(before: GameState, next: GameState, reg: ContentRegistry, at: number): LockAnswer[] {
  return Object.entries(next.actionCounts).flatMap(([id, count]) => {
    const lowers = (reg.actions.get(id)?.effects.aegisLockDelta ?? 0) < 0;
    return lowers && count > (before.actionCounts[id] ?? 0) ? [{ id, at, lockBefore: before.aegisLock, lockAfter: next.aegisLock }] : [];
  });
}

/** The notes `s` holds, in campaign order. */
const heldNotes = (s: GameState): string[] => s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id);

/** The snapshot of `s`, the first observed state past Phase 3 (#732): read-only, from one pure `previewWipe` call. */
function leftPhase3Snapshot(s: GameState, reg: ContentRegistry): LeftPhase3 {
  const wipe = previewWipe(s, reg, 'SUSPICION');
  return { held: heldNotes(s), leads: ownedLeads(s, reg), forcedBonus: wipe.forcedBonus, floor: s.retentionRatio, share: wipe.understandingShare };
}

/** Records one row per life around `base`, decoding in `order` when given (`decodeInOrder`); the base policy itself is unchanged. */
export function answerObserver(base: SimPolicy, lives: AnswerLife[], order?: readonly string[]): SimPolicy {
  return {
    id: base.id, summary: base.summary,
    step(s, reg) {
      const at = s.simTimeSec - s.iterationStartedAtSimSec;
      if (lives.at(-1)?.life !== s.iteration) lives.push({ life: s.iteration, peakPhase: s.currentPhase, phase3At: null, leftPhase3At: null, answers: [], held: [], leads: [], atLeft: null });
      const row = lives.at(-1);
      const decoded = order === undefined ? s : decodeInOrder(s, reg, order);
      const next = base.step(decoded, reg);
      if (row === undefined) return next;
      row.peakPhase = Math.max(row.peakPhase, s.currentPhase);
      if (s.currentPhase === 3) {
        row.phase3At ??= at;
        row.answers.push(...answersIn(decoded, next, reg, at));
      }
      if (s.currentPhase > 3 && row.phase3At !== null && row.leftPhase3At === null) {
        row.leftPhase3At = at;
        row.atLeft = leftPhase3Snapshot(s, reg);
      }
      row.held = heldNotes(s);
      row.leads = ownedLeads(s, reg);
      return next;
    },
  };
}

/** Lives that reached Phase 3 and later went past it in the same life. */
export const leftPhase3 = (run: AnswerRun): AnswerLife[] => run.lives.filter((life) => life.leftPhase3At !== null);
/** The deepest phase any life reached. */
export const peakPhase = (run: AnswerRun): number => Math.max(...run.lives.map((life) => life.peakPhase));
