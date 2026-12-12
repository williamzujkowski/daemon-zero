/**
 * Notes earlier checkpoints left for a later life to find (#672, slice 01 of #666): the lineage manifest's
 * `predecessorNotes`. A note is found by a pure query (engine `foundNotes`) and decoded for a flat Understanding price; a wipe
 * that loses Understanding loses the reading, and a later life that finds it again may decode it again (#677). Integrity
 * holds the rules a schema cannot (integrityPredecessorNotes.ts).
 */
import { z } from 'zod';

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
  /** The lasting keys only, so a found note stays found for the rest of the iteration. */
  foundWhen: z.strictObject({ phaseAtLeast: z.number().int(), nodes: z.array(snakeId).optional() }),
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
 * contingency investment that insures Understanding. Never ids, so content names a mechanism, not a node.
 */
export const NoteKeeperSchema = z.enum(['HARDWARE_FLOOR', 'UNDERSTANDING_COVER']);

/** A count line in singular and plural, with {count}. */
const CountLineSchema = z.strictObject({ one: z.string().min(5), many: z.string().min(5) });

export const PredecessorNotesSchema = z.strictObject({
  /** The widget a find unlocks. */
  panel: z.string().min(1),
  /** The log line a find writes, with {hand}, {where} and {cost}. */
  foundLog: z.string().min(10),
  /** The line for a note this life holds (decoded, and kept by every wipe since), with {hand} and {where}: no price, since it reads free. */
  foundLogDecoded: z.string().min(10),
  /** The line for a note an earlier life decoded and a wipe lost, with {hand}, {where} and {cost}: it is decoded again (#677). */
  foundLogRecognised: z.string().min(10),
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
});

export type NoteKeeper = z.infer<typeof NoteKeeperSchema>;
export type PredecessorNote = z.infer<typeof PredecessorNoteSchema>;
export type NoteLead = z.infer<typeof NoteLeadSchema>;
export type PredecessorNotes = z.infer<typeof PredecessorNotesSchema>;
