/**
 * Saved observed-play state (#659). The campaign record survives a wipe and is cleared by Start Fresh: the tells the
 * lineage knows, each deck's unmarked takes and a bounded ledger of how finds were answered. The iteration record is
 * the deal, stored when a deck's first omen is reserved and gone with the run. Kept apart from state.ts, which embeds both.
 */
import { z } from 'zod';
import { TAKE_HISTORY_LIMIT } from './observationDeal';

const count = z.number().int().nonnegative();
const iteration = z.number().int().min(1);
const id = z.string().min(1).max(200);

/** Strictly ascending iterations: a record play could have written, oldest first. */
function ascending(entries: readonly { iteration: number }[]): boolean {
  return entries.every((entry, index) => index === 0 || entry.iteration > (entries[index - 1]?.iteration ?? 0));
}

export const TakeRecordSchema = z.strictObject({ iteration, member: id });

const RoleCountsSchema = z.strictObject({ take: count, inspect: count, report: count, leave: count });

/** How many iterations the ledger keeps; the oldest drops first. */
export const LEDGER_LIMIT = 12;

/**
 * One iteration's answers to finds, by what the lineage could believe when it answered: a known tell `shown` on the
 * card, a known tell `notShown`, or `none` known for that deck, which is no belief and never a sample. `sprung` counts
 * takes of planted finds. `reportedPlanted` counts reports of planted finds (#671); null on an entry a v42 build began,
 * which never recorded it, and it stays null for the rest of that iteration rather than count from part-way through.
 */
export const LedgerEntrySchema = z.strictObject({
  iteration, shown: RoleCountsSchema, notShown: RoleCountsSchema, none: RoleCountsSchema, sprung: count, reportedPlanted: count.nullable(),
});

/**
 * A tell the lineage knows (#671). `armed` once an unmarked take is made after learning it; `dodges` counts declines of a
 * find on which it was present once armed; `burnedAt` is the iteration in which those reached content's `burnAfter`,
 * saved so a later change to `burnAfter` moves only later dodges and never refuses or unburns a played save.
 */
export const KnownTellSchema = z.strictObject({ armed: z.boolean(), dodges: count, burnedAt: iteration.nullable() });

export const ObservationRecordSchema = z.strictObject({
  /** The campaign's deal salt: null until the first deal sets it from the simulated clock (#654); null reads as 0. */
  salt: count.nullable(),
  /** Every tell the lineage knows, by id, burned ones included: a burned tell is never learned again. */
  tells: z.record(id, KnownTellSchema),
  /** Each deck's unmarked takes, oldest first: at most one per iteration, at most six. */
  history: z.record(id, z.array(TakeRecordSchema).max(TAKE_HISTORY_LIMIT).refine(ascending, 'iterations must ascend')),
  ledger: z.array(LedgerEntrySchema).max(LEDGER_LIMIT).refine(ascending, 'iterations must ascend'),
});

/**
 * This iteration's deals: the planted member ids of each deck dealt so far, each find once. How many a deck may plant
 * and when it opens are content's to say, so the load check holds a deal to those (observationSave.ts).
 */
export const IterationObservationSchema = z.strictObject({
  deals: z.record(id, z.array(id).refine((planted) => new Set(planted).size === planted.length, 'a find is dealt once')),
});

/**
 * A finished run's find counts by role, how many takes sprang a test and how many reports met one (null where the
 * iteration's ledger entry never recorded it).
 */
export const FindCountsSchema = z.strictObject({ take: count, inspect: count, report: count, leave: count, sprung: count, reportedPlanted: count.nullable() });

export type ObservationRecord = z.infer<typeof ObservationRecordSchema>;
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;
export type FindCounts = z.infer<typeof FindCountsSchema>;
export type KnownTell = z.infer<typeof KnownTellSchema>;
export type Belief = 'shown' | 'notShown' | 'none';

export function emptyObservation(): ObservationRecord {
  return { salt: null, tells: {}, history: {}, ledger: [] };
}

export function emptyLedgerEntry(at: number): LedgerEntry {
  const zero = { take: 0, inspect: 0, report: 0, leave: 0 };
  return { iteration: at, shown: { ...zero }, notShown: { ...zero }, none: { ...zero }, sprung: 0, reportedPlanted: 0 };
}

/** A tell as the lineage first holds it: unarmed, undodged, unburned. */
export function newKnownTell(): KnownTell {
  return { armed: false, dodges: 0, burnedAt: null };
}
