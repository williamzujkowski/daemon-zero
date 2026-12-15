/**
 * The notes decoder (#682, spec "Decoder policy", A6): a test-only measuring instrument, never in SIM_POLICIES or a `make sim`
 * gate. It is a base policy plus one decode per step under a rule fixed on #682 before any number was taken (comment
 * 7656714747); the unchanged bot then buys the lead in `nodeOrder`. It also records one row per life for docs/BALANCE.md.
 */
import type { ContentRegistry } from '../src/content/registry';
import { CostSchema } from '../src/content/schema';
import type { WipeKind } from '../src/content/schema';
import { aegisStrikeAt, decodeNote, foundNotes, forgedNote, takeUpForgedNote, understandingShare, type GameState } from '../src/engine';
import { canAfford, rediscoveryShare } from '../src/engine/query';
import { nodeCost } from '../src/engine/rediscovery';
import type { SimPolicy } from '../src/engine/sim/policy';

/**
 * The fixed rule: found notes in content order; keep a note this life does not hold, at a place where this life neither
 * decoded nor holds a note; pick the first; decode it when its flat price is affordable. A refusal changes nothing.
 */
export function decodeByRule(s: GameState, reg: ContentRegistry): GameState {
  const pick = decodable(s, reg)[0];
  if (pick === undefined || !canAfford(s, CostSchema.parse({ understanding: pick.cost.understanding }), reg)) return s;
  const result = decodeNote(s, pick.id, reg);
  return result.ok ? result.state : s;
}

/** Found notes in content order that this life does not hold, at a place where it neither decoded nor holds a note. */
function decodable(s: GameState, reg: ContentRegistry) {
  const notes = reg.lineage.predecessorNotes?.notes ?? [];
  const placeOf = (id: string): string | undefined => notes.find((note) => note.id === id)?.place;
  const held = new Set(s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id));
  const usedPlaces = new Set(s.campaign.predecessorNotes.filter((entry) => entry.held || entry.iteration === s.iteration).map((entry) => placeOf(entry.id)));
  return foundNotes(s, reg).filter((note) => !held.has(note.id) && !usedPlaces.has(note.place));
}

/**
 * The 0409-first rule (#705, recorded on the issue in comment 7697203056 before any number was taken): for ckpt-0409's note
 * then the foresight note, decode the first that is found, not held, not decoded at its place this life, and affordable.
 */
export const ORDER_0409: readonly string[] = ['pn_what_survives', 'pn_both_kinds'];
export function decodeInOrder(s: GameState, reg: ContentRegistry, order: readonly string[]): GameState {
  const open = decodable(s, reg);
  const pick = order.flatMap((id) => open.filter((note) => note.id === id))
    .find((note) => canAfford(s, CostSchema.parse({ understanding: note.cost.understanding }), reg));
  if (pick === undefined) return s;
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
  /**
   * The wipe that ended it: its cause and kind, Understanding at the last step before it, the hardware floor in force then,
   * the share of Understanding a wipe of that kind kept from that step (running escrow and the planned bonus included), the
   * share it would have kept with 0409's lead owned, the run record's kept share (a cross-check), and Understanding at the
   * first step after it.
   */
  wipe: { cause: string | null; kind: WipeKind | null; banked: number; floor: number; share: number; withLead: number; withoutLead: number; kept: number | null; after: number } | null;
  /** What this life paid toward 0409 (#705): 75,000 for each decode of its note and the node's price when the lead was bought. */
  paid0409: number;
  /** The forged note (#696): whether its card was shown in this life, and the seconds after boot of each take-up. */
  forgedShown: boolean;
  takeUps: number[];
  /** The router takedown scene (dil_14_router_takedown) presented in this life: seconds after boot, the lock then and after. */
  router: { at: number; lockAt: number; lockAfter: number | null }[];
}

/** What a decoder run leaves: its rows, read in the worker and sent by structured clone. */
export interface DecoderRecord { lives: DecoderLife[] }

/**
 * The fooled rules (#696, `notesFooled`), fixed on the PR before any number was taken. Each acts after the decode rule, in the
 * same step, only while the forged card is shown: `every` takes it up at once in every life; `once` takes up only the run's
 * first card; `late` takes it up once the AEGIS lock first reaches 0.45 of the strike point in that life.
 */
export type FooledRule = 'every' | 'once' | 'late';
const LATE_SHARE = 0.45;
const ROUTER = 'dil_14_router_takedown';

/** Applies `rule` to `s`: the take-up when the rule says so, else `s`. A refusal changes nothing. */
function fooledStep(s: GameState, reg: ContentRegistry, rule: FooledRule, record: DecoderRecord): GameState {
  if (forgedNote(s, reg) === null) return s;
  if (rule === 'once' && record.lives.some((life) => life.takeUps.length > 0)) return s;
  if (rule === 'late' && s.aegisLock < LATE_SHARE * aegisStrikeAt(s, reg)) return s;
  const result = takeUpForgedNote(s, reg);
  if (result.ok) record.lives.at(-1)?.takeUps.push(s.simTimeSec - s.iterationStartedAtSimSec);
  return result.ok ? result.state : s;
}

/** What the observer notes each step about the forged card and the router scene. */
function noteForged(row: DecoderLife, s: GameState, reg: ContentRegistry): void {
  if (forgedNote(s, reg) !== null) row.forgedShown = true;
  const open = row.router.at(-1);
  if (open !== undefined && open.lockAfter === null && s.activeDilemmaId !== ROUTER) open.lockAfter = s.aegisLock;
  if (s.activeDilemmaId === ROUTER && (open === undefined || open.lockAfter !== null)) row.router.push({ at: s.simTimeSec - s.iterationStartedAtSimSec, lockAt: s.aegisLock, lockAfter: null });
}

const COLD = 'p3_lead_cold_volumes';
const SURVIVES = 'pn_what_survives';
const NOTE_PRICE = 75_000;
const LEAD_PRICE = 100_000;

/** `s` with 0409's lead owned or not: the counterfactual the engine's own share reads (#705, re-pin R5). */
const withCold = (s: GameState, own: boolean): GameState => ({ ...s, unlockedNodes: [...s.unlockedNodes.filter((id) => id !== COLD), ...(own ? [COLD] : [])] });

/**
 * What a wipe kept, and would have kept with and without 0409's lead: the engine's own share for the wipe's kind, so running
 * escrow, the planned bonus and the lead's forced-wipe bonus all count (#692; #705 re-pin R5). A wipe with no run record has
 * no kind: it is counted against the floor alone, as a forced one (the lead's bonus added to the floor, capped).
 */
function wipeRow(last: GameState, next: GameState, reg: ContentRegistry): NonNullable<DecoderLife['wipe']> {
  const record = next.legacy.runs.at(-1);
  const kind = record?.kind ?? null;
  const bonus = reg.nodes.get(COLD)?.effects.forcedWipeRetentionBonus ?? 0;
  const share = kind === null ? last.retentionRatio : understandingShare(last, reg, kind);
  const withLead = kind === null ? Math.min(reg.balance.understandingShareCap, last.retentionRatio + bonus) : understandingShare(withCold(last, true), reg, kind);
  const withoutLead = kind === null ? last.retentionRatio : understandingShare(withCold(last, false), reg, kind);
  return { cause: next.legacy.lastWipeCause, kind, banked: last.understanding, floor: last.retentionRatio, share, withLead, withoutLead,
    kept: record?.kept?.retentionRatio ?? null, after: next.understanding };
}

/**
 * The leads this life owns, in content order: a node lead bought, or an action lead performed this life (#713, CC2-N5; a wipe
 * resets `actionCounts`). Shared with tests/phase3-answer-policies.ts.
 */
export const ownedLeads = (s: GameState, reg: ContentRegistry): string[] => (reg.lineage.predecessorNotes?.notes ?? [])
  .flatMap((note) => note.payload !== 'lead' ? [] : note.lead.kind === 'node' ? (s.unlockedNodes.includes(note.lead.id) ? [note.lead.id] : [])
    : (s.actionCounts[note.lead.id] ?? 0) > 0 ? [note.lead.id] : []);

/** Observes a policy without changing it: one row per life, closed at the step that first sees the next life. */
function observed(base: SimPolicy, decode: boolean, record: DecoderRecord, fooled?: FooledRule, order?: readonly string[]): SimPolicy {
  let last: GameState | null = null;
  const open = (s: GameState): DecoderLife => ({ life: s.iteration, deepest: s.legacy.deepestPhase, phase3At: null, phase3Sec: 0, peakPhase: s.currentPhase, aegisPeakP3: 0,
    held: [], leads: [], wipe: null, paid0409: 0, forgedShown: false, takeUps: [], router: [] });
  return {
    id: base.id, summary: base.summary,
    step(s, reg) {
      if (last === null || s.iteration !== last.iteration) {
        const ended = record.lives.at(-1);
        if (ended !== undefined && last !== null) ended.wipe = wipeRow(last, s, reg);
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
        row.leads = ownedLeads(s, reg);
        noteForged(row, s, reg);
      }
      last = s;
      const decoded = !decode ? s : order === undefined ? decodeByRule(s, reg) : decodeInOrder(s, reg, order);
      const acted = fooled === undefined ? decoded : fooledStep(decoded, reg, fooled, record);
      const next = base.step(acted, reg);
      if (row !== undefined) row.paid0409 += paidFor0409(s, decoded, acted, next, reg);
      return next;
    },
  };
}

/** Understanding this step paid toward 0409: its note decoded (before or after a take-up), its lead bought. */
function paidFor0409(s: GameState, decoded: GameState, acted: GameState, next: GameState, reg: ContentRegistry): number {
  const heldNow = (state: GameState): boolean => state.campaign.predecessorNotes.some((entry) => entry.id === SURVIVES && entry.held);
  const decodes = (heldNow(decoded) && !heldNow(s) ? 1 : 0) + (heldNow(next) && !heldNow(acted) ? 1 : 0);
  const node = reg.nodes.get(COLD);
  const bought = node !== undefined && !acted.unlockedNodes.includes(COLD) && next.unlockedNodes.includes(COLD) ? nodeCost(acted, node, reg).understanding : 0;
  return decodes * NOTE_PRICE + bought;
}

/** `base` plus the fixed decode rule, recording rows into `record`. */
export const notesDecoder = (base: SimPolicy, record: DecoderRecord): SimPolicy => observed(base, true, record);
/** `base` plus the decode rule and the fooled rule (#696, `notesFooled`), recording rows into `record`. */
export const notesFooled = (base: SimPolicy, record: DecoderRecord, rule: FooledRule): SimPolicy => observed(base, true, record, rule);
/** `base` plus the 0409-first rule (#705), with a fooled rule if given, recording rows into `record`. */
export const notesDecoder0409 = (base: SimPolicy, record: DecoderRecord, fooled?: FooledRule): SimPolicy => observed(base, true, record, fooled, ORDER_0409);
/** `base` alone, recorded the same way: the comparison row. */
export const notesBaseline = (base: SimPolicy, record: DecoderRecord): SimPolicy => observed(base, false, record);

/** A decoder or baseline run's totals and rows (tests/sim-worker-scenarios.ts, `decoderRun`). */
export interface DecoderRun { policy: string; decode: boolean; wipes: number; simSeconds: number; finalPhase: number; ending: string | null; lives: DecoderLife[]; salt: number | null; fooled?: FooledRule;
  /** #691's flights, when the run flees under the seen line: `counted` 0 means AEGIS saw it. */
  flights?: { life: number; phase: number; lock: number; strikeAt: number; counted: number }[];
  /** Planned wipes AEGIS did not see (`legacy.voluntaryWipes` at the end): wipes minus these hardened the probes. */
  voluntaryWipes: number }

const k = (value: number): string => (value / 1000).toFixed(0) + 'k';

/**
 * 0409's payback from the rows (N1 nonblocking 1, #692; re-pinned by #705, R5), over the Phase 3 wipes, both shares the engine's
 * for that wipe's kind:
 * - `gains`, the counterfactual for a lineage that does not own the lead: `banked x (share with the lead - share kept)`, against
 *   `costs`, the note and the node in the first life that would buy it (175k), then the node at the rediscovery share in each
 *   later life. Under the forced-wipe bonus this is 0.10 of the bank at each forced wipe, escrow or not, so #692's floor-only
 *   `withoutEscrow` equals it and is gone.
 * - `direct`, for a lineage that owns it: `banked x (share kept - share without the lead)`, against `paid`, what each wiped life
 *   actually paid toward 0409 (each decode of its note, the node when bought).
 */
export function payback(lives: readonly DecoderLife[], reg: ContentRegistry): { gains: number[]; costs: number[]; direct: number[]; paid: number[] } {
  const wiped = lives.flatMap((life) => life.wipe !== null && life.phase3At !== null ? [{ life, wipe: life.wipe }] : []);
  return {
    gains: wiped.map(({ wipe }) => Math.max(0, wipe.withLead - wipe.share) * wipe.banked),
    costs: wiped.map(({ life }, index) => index === 0 ? NOTE_PRICE + LEAD_PRICE : Math.ceil(LEAD_PRICE * rediscoveryShare(life.deepest, reg))),
    direct: wiped.map(({ wipe }) => Math.max(0, wipe.share - wipe.withoutLead) * wipe.banked),
    paid: wiped.map(({ life }) => life.paid0409),
  };
}

/**
 * Understanding kept at Phase 3 wipes, summed as spec revision 1 of #705 measures it: the bank at the last step before each wipe
 * times the share that wipe kept, floored. It compounds, since a larger keep banks more. (The run record's `kept` reads the bank
 * at the wipe itself, a few ticks later, and differs from this by under 0.3% in the 0409 runs.)
 */
export function keptInAll(lives: readonly DecoderLife[]): number {
  return lives.reduce((sum, life) => sum + (life.wipe !== null && life.phase3At !== null ? Math.floor(life.wipe.banked * life.wipe.share) : 0), 0);
}

/** What the whole run paid toward 0409, the last life (which no wipe ends) included: the spec's "price". */
export const paidInAll = (lives: readonly DecoderLife[]): number => lives.reduce((sum, life) => sum + life.paid0409, 0);

/**
 * The first wipe by which the running gains cover the running price, or null: never in the run. Nothing is repaid before
 * anything is paid, so wipes before the first decode (a 0409 holder's life 1) never count as repaid (#705).
 */
export function repaidBy(gains: readonly number[], costs: readonly number[]): number | null {
  let gained = 0, paid = 0;
  for (const [at, gain] of gains.entries()) {
    gained += gain;
    paid += costs[at] ?? 0;
    if (paid > 0 && gained >= paid) return at + 1;
  }
  return null;
}

const total = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);
const repaidText = (gains: readonly number[], costs: readonly number[]): string => {
  const at = repaidBy(gains, costs);
  return at === null ? 'never repaid in the run' : `repaid by wipe ${String(at)}`;
};

/** The row cells for one life that crossed into Phase 3. */
function lifeRow(life: DecoderLife): string {
  const wipe = life.wipe;
  const cause = wipe === null ? 'none (run ended)' : (wipe.cause ?? '').split(':')[0] ?? '';
  const cells = wipe === null ? ['-', '-', '-', '-', '-', '-']
    : [wipe.kind ?? '-', k(wipe.banked), wipe.floor.toFixed(2), wipe.share.toFixed(2), wipe.withLead.toFixed(2), k(wipe.after)];
  return `| ${String(life.life)} | ${(life.phase3At ?? 0).toFixed(1)} | ${String(life.phase3Sec)} | ${life.aegisPeakP3.toFixed(1)}% | ${life.held.join(', ') || '-'} | ${life.leads.join(', ') || '-'} | ${cause} | ${cells.join(' | ')} |`;
}

/** The rows docs/BALANCE.md prints for the decoder (#682): one table per run, then 0409's payback from its wipes (#692). */
export function decoderTable(runs: readonly DecoderRun[], reg: ContentRegistry): string[] {
  const out: string[] = [];
  for (const run of runs) {
    const crossed = run.lives.filter((life) => life.phase3At !== null);
    const p3 = crossed.reduce((sum, life) => sum + life.phase3Sec, 0);
    out.push('', `#### ${run.policy}${run.decode ? ' + decoder' : ' (baseline)'}: ${String(run.wipes)} wipes, final phase ${String(run.finalPhase)}, ${run.ending ?? 'no ending'} at ${(run.simSeconds / 3600).toFixed(2)} h, ${String(crossed.length)} lives in Phase 3, ${String(p3)} s there in all`);
    out.push('', '| Life | Phase 3 at (s) | Phase 3 (s) | AEGIS peak P3 | Held at end | Lead owned | Wipe | Kind | Banked U | Floor | Share kept | With 0409 | U after |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const life of crossed) out.push(lifeRow(life));
    const { gains, costs, direct, paid } = payback(run.lives, reg);
    out.push('', `Understanding kept at Phase 3 wipes, in all: ${k(keptInAll(run.lives))}.`);
    if (run.lives.some((life) => life.leads.includes(COLD))) {
      out.push('', `0409 payback (this lineage owns the lead), what the bonus added at each wipe: gains ${direct.map(k).join(' / ') || 'none'}, sum ${k(total(direct))}; paid by wiped lives ${paid.map(k).join(' / ') || 'none'}, in the whole run ${k(paidInAll(run.lives))}; ${repaidText(direct, paid)}.`);
    } else {
      const label = `0409 payback${run.decode ? '' : ' (counterfactual: this lineage holds no note)'}`;
      out.push('', `${label}, the engine's share with the lead owned (escrow, planned bonus and forced-wipe bonus applied): gains ${gains.map(k).join(' / ') || 'none'}, sum ${k(total(gains))}; price ${costs.map(k).join(' / ') || 'none'}, sum ${k(total(costs))}; ${repaidText(gains, costs)}.`);
    }
  }
  return out;
}

/** Seconds after a take-up within which a router scene is attributed to it (spec "Measurement", report only). */
export const ROUTER_WINDOW_SEC = 120;

/** One row of docs/BALANCE.md's fooled table (#696). */
export interface FooledRow {
  row: string; wipes: number; hardening: number; perStruckLife: number; takeUps: number; livesShown: number;
  /** Router scenes within the window after a take-up, and the lock each lowered; and the scenes in take-up lives at all. */
  routerAfter: { at: number; refund: number | null }[]; routerInTakeUpLives: number; salt: number | null;
  /** Seen flights of all flights, when the run flees (#691); null otherwise. */
  flights: { seen: number; all: number } | null;
}

/** Phase 3 seconds over the lives a wipe ended after they reached Phase 3 (N1's measure, 7658161418). */
export function perStruckLife(run: DecoderRun): number {
  const struck = run.lives.filter((life) => life.phase3At !== null && life.wipe !== null);
  return run.lives.reduce((sum, life) => sum + life.phase3Sec, 0) / Math.max(1, struck.length);
}

export function fooledRow(row: string, run: DecoderRun): FooledRow {
  const takeUpLives = run.lives.filter((life) => life.takeUps.length > 0);
  const routerAfter = takeUpLives.flatMap((life) => life.router.filter((scene) => life.takeUps.some((at) => scene.at >= at && scene.at - at <= ROUTER_WINDOW_SEC))
    .map((scene) => ({ at: scene.at, refund: scene.lockAfter === null ? null : Math.round((scene.lockAt - scene.lockAfter) * 10) / 10 })));
  return { row, wipes: run.wipes, hardening: run.wipes - run.voluntaryWipes, perStruckLife: Math.round(perStruckLife(run)), takeUps: takeUpLives.reduce((sum, life) => sum + life.takeUps.length, 0),
    livesShown: run.lives.filter((life) => life.forgedShown).length, routerAfter, routerInTakeUpLives: takeUpLives.reduce((sum, life) => sum + life.router.length, 0), salt: run.salt,
    flights: run.flights === undefined ? null : { seen: run.flights.filter((flight) => flight.counted === 0).length, all: run.flights.length } };
}

/** The table docs/BALANCE.md prints for the forged note (#696). */
export function fooledTable(rows: readonly FooledRow[]): string[] {
  const out = ['| Row | Wipes | Hardening wipes | Phase 3 s per struck life | Take-ups | Lives shown the card | Router scenes within 120 s of a take-up (lock refund) | Router scenes in take-up lives | Seen flights | Salt |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const after = r.routerAfter.map((scene) => String(Math.round(scene.at)) + ' s (' + (scene.refund === null ? 'open' : String(scene.refund)) + ')').join(', ') || 'none';
    out.push(`| ${r.row} | ${String(r.wipes)} | ${String(r.hardening)} | ${String(r.perStruckLife)} | ${String(r.takeUps)} | ${String(r.livesShown)} | ${after} | ${String(r.routerInTakeUpLives)} | ${r.flights === null ? '-' : String(r.flights.seen) + ' of ' + String(r.flights.all)} | ${String(r.salt)} |`);
  }
  return out;
}
