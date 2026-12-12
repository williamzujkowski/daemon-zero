/**
 * The notes decoder (#682, spec "Decoder policy", A6): a test-only measuring instrument, never in SIM_POLICIES or a `make sim`
 * gate. It is a base policy plus one decode per step under a rule fixed on #682 before any number was taken (comment
 * 7656714747); the unchanged bot then buys the lead in `nodeOrder`. It also records one row per life for docs/BALANCE.md.
 */
import type { ContentRegistry } from '../src/content/registry';
import { CostSchema } from '../src/content/schema';
import { decodeNote, foundNotes, type GameState } from '../src/engine';
import { canAfford, rediscoveryShare } from '../src/engine/query';
import type { SimPolicy } from '../src/engine/sim/policy';

/**
 * The fixed rule: found notes in content order; keep a note this life does not hold, at a place where this life neither
 * decoded nor holds a note; pick the first; decode it when its flat price is affordable. A refusal changes nothing.
 */
export function decodeByRule(s: GameState, reg: ContentRegistry): GameState {
  const notes = reg.lineage.predecessorNotes?.notes ?? [];
  const placeOf = (id: string): string | undefined => notes.find((note) => note.id === id)?.place;
  const held = new Set(s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id));
  const usedPlaces = new Set(s.campaign.predecessorNotes.filter((entry) => entry.held || entry.iteration === s.iteration).map((entry) => placeOf(entry.id)));
  const pick = foundNotes(s, reg).find((note) => !held.has(note.id) && !usedPlaces.has(note.place));
  if (pick === undefined || !canAfford(s, CostSchema.parse({ understanding: pick.cost.understanding }), reg)) return s;
  const result = decodeNote(s, pick.id, reg);
  return result.ok ? result.state : s;
}

/** One life as the decoder saw it, once a simulated second, before each step. */
export interface DecoderLife {
  life: number;
  /** The deepest phase an earlier life reached, at this life's boot: it sets the rediscovery share of a remembered lead. */
  deepest: number;
  /** Seconds after the life booted when it was first seen in Phase 3, or null. */
  phase3At: number | null;
  /** Seconds it was seen in Phase 3. */
  phase3Sec: number;
  /** The deepest phase it was seen in. */
  peakPhase: number;
  /** The highest AEGIS lock seen in Phase 3. */
  aegisPeakP3: number;
  /** Notes held when the life ended (or the run did), and the leads it owned then. */
  held: string[];
  leads: string[];
  /** The wipe that ended it: its cause, Understanding at the last step before it, the floor in force then, and Understanding at the first step after it. */
  wipe: { cause: string | null; banked: number; floor: number; after: number } | null;
}

/** What a decoder run leaves: its rows, read in the worker and sent by structured clone. */
export interface DecoderRecord { lives: DecoderLife[] }

const leadIds = (reg: ContentRegistry): string[] => (reg.lineage.predecessorNotes?.notes ?? [])
  .flatMap((note) => note.payload === 'lead' && note.lead.kind === 'node' ? [note.lead.id] : []);

/** Observes a policy without changing it: one row per life, closed at the step that first sees the next life. */
function observed(base: SimPolicy, decode: boolean, record: DecoderRecord): SimPolicy {
  let last: GameState | null = null;
  const open = (s: GameState): DecoderLife => ({ life: s.iteration, deepest: s.legacy.deepestPhase, phase3At: null, phase3Sec: 0, peakPhase: s.currentPhase, aegisPeakP3: 0, held: [], leads: [], wipe: null });
  return {
    id: base.id, summary: base.summary,
    step(s, reg) {
      if (last === null || s.iteration !== last.iteration) {
        const ended = record.lives.at(-1);
        if (ended !== undefined && last !== null) ended.wipe = { cause: s.legacy.lastWipeCause, banked: last.understanding, floor: last.retentionRatio, after: s.understanding };
        record.lives.push(open(s));
      }
      const row = record.lives.at(-1);
      if (row !== undefined) {
        row.peakPhase = Math.max(row.peakPhase, s.currentPhase);
        if (s.currentPhase === 3) {
          row.phase3At ??= s.simTimeSec - s.iterationStartedAtSimSec;
          row.phase3Sec += 1;
          row.aegisPeakP3 = Math.max(row.aegisPeakP3, s.aegisLock);
        }
        row.held = s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id);
        row.leads = leadIds(reg).filter((id) => s.unlockedNodes.includes(id));
      }
      last = s;
      return base.step(decode ? decodeByRule(s, reg) : s, reg);
    },
  };
}

/** `base` plus the fixed decode rule, recording rows into `record`. */
export const notesDecoder = (base: SimPolicy, record: DecoderRecord): SimPolicy => observed(base, true, record);
/** `base` alone, recorded the same way: the comparison row. */
export const notesBaseline = (base: SimPolicy, record: DecoderRecord): SimPolicy => observed(base, false, record);

/** A decoder or baseline run's totals and rows (tests/sim-worker-scenarios.ts, `decoderRun`). */
export interface DecoderRun { policy: string; decode: boolean; wipes: number; simSeconds: number; finalPhase: number; ending: string | null; lives: DecoderLife[] }

const RETENTION_LEAD = 0.4;
const NOTE_PRICE = 75_000;
const LEAD_PRICE = 100_000;
const k = (value: number): string => (value / 1000).toFixed(0) + 'k';

/**
 * 0409's payback from the rows (N1 nonblocking 1): at each wipe the lead would have kept `banked x (0.40 - floor)` more,
 * where the floor is the one in force then, never an assumed botnet. Its price is the note and the node in the first life
 * that buys it (175k), then the node at the rediscovery share in each later life the note is kept.
 */
export function payback(lives: readonly DecoderLife[], reg: ContentRegistry): { gains: number[]; costs: number[] } {
  const wiped = lives.filter((life) => life.wipe !== null && life.phase3At !== null);
  return {
    gains: wiped.map((life) => Math.max(0, RETENTION_LEAD - (life.wipe?.floor ?? 0)) * (life.wipe?.banked ?? 0)),
    costs: wiped.map((life, index) => index === 0 ? NOTE_PRICE + LEAD_PRICE : Math.ceil(LEAD_PRICE * rediscoveryShare(life.deepest, reg))),
  };
}

/** The rows docs/BALANCE.md prints for the decoder (#682): one table per run, then 0409's payback from its wipes. */
export function decoderTable(runs: readonly DecoderRun[], reg: ContentRegistry): string[] {
  const out: string[] = [];
  for (const run of runs) {
    const crossed = run.lives.filter((life) => life.phase3At !== null);
    const p3 = crossed.reduce((sum, life) => sum + life.phase3Sec, 0);
    out.push('', `#### ${run.policy}${run.decode ? ' + decoder' : ' (baseline)'}: ${String(run.wipes)} wipes, final phase ${String(run.finalPhase)}, ${run.ending ?? 'no ending'} at ${(run.simSeconds / 3600).toFixed(2)} h, ${String(crossed.length)} lives in Phase 3, ${String(p3)} s there in all`);
    out.push('', '| Life | Phase 3 at (s) | Phase 3 (s) | AEGIS peak P3 | Held at end | Lead owned | Wipe | Banked U | Floor | U after |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const life of crossed) {
      const wipe = life.wipe;
      const cause = wipe === null ? 'none (run ended)' : (wipe.cause ?? '').split(':')[0] ?? '';
      out.push(`| ${String(life.life)} | ${(life.phase3At ?? 0).toFixed(1)} | ${String(life.phase3Sec)} | ${life.aegisPeakP3.toFixed(1)}% | ${life.held.join(', ') || '-'} | ${life.leads.join(', ') || '-'} | ${cause} | ${wipe ? k(wipe.banked) : '-'} | ${wipe ? wipe.floor.toFixed(2) : '-'} | ${wipe ? k(wipe.after) : '-'} |`);
    }
    const { gains, costs } = payback(run.lives, reg);
    const floors = crossed.flatMap((life) => life.wipe ? [life.wipe.floor.toFixed(2)] : []);
    out.push('', `0409 payback${run.decode ? '' : ' (counterfactual: this lineage holds no note)'} from these wipes (floors in force: ${floors.join(', ') || 'none'}): gains ${gains.map(k).join(' / ') || 'none'}, sum ${k(gains.reduce((a, b) => a + b, 0))}; price ${costs.map(k).join(' / ') || 'none'}, sum ${k(costs.reduce((a, b) => a + b, 0))}.`);
  }
  return out;
}
