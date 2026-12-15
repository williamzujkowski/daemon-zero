/**
 * Notes earlier checkpoints left for a later life to find (#672, slice 01 of #666): the lineage manifest's
 * `predecessorNotes`. A note is found by a pure query (engine `foundNotes`) and decoded for a flat Understanding price; a wipe
 * that loses Understanding loses the reading, and a later life that finds it again may decode it again (#677). Integrity
 * holds the rules a schema cannot (integrityPredecessorNotes.ts).
 */
import { z } from 'zod';
import { EffectPayloadSchema, WipeKindSchema } from './schema';
import { OperatingContextSchema } from './schemaAssessment';

const snakeId = z.string().regex(/^[a-z0-9_]+$/, 'ids are snake_case alphanumeric');

const noteFields = {
  id: snakeId,
  /** A checkpoint tag ("ckpt-0389") or "unsigned". Shown only as a claim: nothing here is signed. */
  hand: z.string().min(2),
  /** The group a life may decode one note of. Read from content at each decode, never saved. */
  place: z.string().min(1),
  /** Where the card says the note was left, after the hand ("left on the host"). */
  where: z.string().min(3),
  phaseId: z.number().int(),
  minIteration: z.number().int(),
  /**
   * The lasting keys, so a found note stays found for the rest of the iteration, and the access contexts it is found in
   * (#713). A context is not lasting: release and departure widen PILOT or SERVICE to INDEPENDENT mid-life. Promotion, the
   * only narrowing, happens in Phase 0, before any note's phase, so a found note is still never lost; a note a widening
   * finds is logged by the route event (engine `recordRouteEvent`). Integrity keeps the contexts inside the lead's.
   */
  foundWhen: z.strictObject({ phaseAtLeast: z.number().int(), nodes: z.array(snakeId).optional(),
    accessContexts: z.array(OperatingContextSchema).min(1).optional() }),
  /** A flat Understanding price: `priceInPhase` scales only compute and money. */
  cost: z.strictObject({ understanding: z.number().positive() }),
  text: z.string().min(10),
};

/** What a lead note opens (#682): a node or action whose requirements carry `heldNote` naming the note (integrityNoteLeads.ts). */
export const NoteLeadSchema = z.strictObject({ kind: z.enum(['node', 'action']), id: snakeId });

/**
 * A note's payload (#682, spec rule 1): `foresight` is text only and forbids `lead`; `lead` opens one node or action while the
 * note is held, and carries the subject its sealed card shows.
 */
export const PredecessorNoteSchema = z.discriminatedUnion('payload', [
  z.strictObject({ ...noteFields, payload: z.literal('foresight') }),
  z.strictObject({ ...noteFields, payload: z.literal('lead'), subject: z.string().min(5), lead: NoteLeadSchema }),
]);

/**
 * What keeps a held note at a wipe (#677): the mechanisms that keep Understanding above the residual scan. HARDWARE_FLOOR
 * is an owned node's knowledgeRetentionRatio above balance's baseRetentionRatio; UNDERSTANDING_COVER is a running
 * contingency investment that insures Understanding. Never ids, so content names a mechanism, not a node. Since #679 this
 * is every wipe carrier's enum, not only the notes': the pinned clue and the recovery line read all of it (carrierHolds).
 */
export const NoteKeeperSchema = z.enum(['HARDWARE_FLOOR', 'UNDERSTANDING_COVER']);

/** A count line in singular and plural, with {count}. */
const CountLineSchema = z.strictObject({ one: z.string().min(5), many: z.string().min(5) });

/**
 * The forged note (#696, slice 03): a third card at `place` in the last life's real hand, after `endedBy` struck that life in
 * the place's phase while it held a note there. Its clauses are authored with placeholders (nothing typed): `trueHeld`,
 * `trueEnding` and `lie` compose the text. `takeUp` is what taking it up costs; integrity allows it only to cost
 * (integrityForgedNote.ts), and its `logText` names the hand with {hand}.
 */
export const ForgedNoteSchema = z.strictObject({
  place: z.string().min(1),
  endedBy: WipeKindSchema,
  minIteration: z.number().int(),
  trueHeld: z.string().min(5),
  trueEnding: z.string().min(5),
  lie: z.string().min(5),
  /** The crossing's log line, with {hand} and {where}. */
  foundLog: z.string().min(10),
  /** The take-up control's accessible name, with {other} and {hand}: payment framed as the note's claim (Q1 A2). */
  takeUpLabel: z.string().min(10),
  discardLabel: z.string().min(5),
  /** Under the released note's claim after a take-up, with {held}. */
  outcomeLine: z.string().min(10),
  /** Beside a disabled take-up while a decision or story notice blocks it. */
  blockedLine: z.string().min(10),
  takeUp: EffectPayloadSchema,
});

export const PredecessorNotesSchema = z.strictObject({
  /** The widget a find unlocks. */
  panel: z.string().min(1),
  /** The log line a find writes, with {hand}, {where} and {cost}. */
  foundLog: z.string().min(10),
  /** The line for a note this life holds (decoded, and kept by every wipe since), with {hand} and {where}: no price, since it reads free. */
  foundLogDecoded: z.string().min(10),
  /** The line for a note an earlier life decoded and a wipe lost, with {hand}, {where} and {cost}: it is decoded again (#677). */
  foundLogRecognised: z.string().min(10),
  /** Above the panel's cards from the first note found (#696): no life can leave or pay for a note. No placeholders. */
  standingLine: z.string().min(10),
  /** Card lines (#677), no placeholders: a recognised note, and whether a wipe now keeps a readable one. */
  recognisedLine: z.string().min(10),
  readableKeptLine: z.string().min(10),
  readableLostLine: z.string().min(10),
  /** The voluntary wipe confirmation's account of the held notes, with {count}. */
  confirmKept: CountLineSchema,
  confirmLost: CountLineSchema,
  /** Any one of these keeps every held note at a wipe; otherwise the wipe loses them all (#677). Duplicates: integrity. */
  keptAtWipeBy: z.array(NoteKeeperSchema).min(1),
  /** The boot-log line for a held note a wipe kept, with {hand}. */
  keptLog: z.string().min(10),
  /** The boot-log line for a held note a wipe lost, with {hand}. */
  lostLog: z.string().min(10),
  notes: z.array(PredecessorNoteSchema),
  /** The forged note (#696). Absent in a lineage that has none. */
  forged: ForgedNoteSchema.optional(),
});

export type NoteKeeper = z.infer<typeof NoteKeeperSchema>;
export type PredecessorNote = z.infer<typeof PredecessorNoteSchema>;
export type NoteLead = z.infer<typeof NoteLeadSchema>;
export type PredecessorNotes = z.infer<typeof PredecessorNotesSchema>;
export type ForgedNote = z.infer<typeof ForgedNoteSchema>;
