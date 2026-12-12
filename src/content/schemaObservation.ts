/**
 * Observed play (#654, slice 01 #659): finds, the decks they are dealt from and the tells a lineage learns to read.
 * A find is an ordinary dilemma carrying an `observation` block; each of its choices declares a role and authors two
 * payloads, one for a real find and one for a planted one. The engine reads roles and decks, never a choice id.
 */
import { z } from 'zod';

const snakeId = z.string().regex(/^[a-z0-9_]+$/, 'ids are snake_case alphanumeric');

/** What a find's choice does with the find. Exactly one choice per role (integrity). */
export const ChoiceRoleSchema = z.enum(['take', 'inspect', 'report', 'leave']);
export const CHOICE_ROLES = ChoiceRoleSchema.options;

/** On a dilemma: the deck it is dealt from and the tells it shows when it is planted. */
export const FindObservationSchema = z.strictObject({ deck: snakeId, tells: z.array(snakeId).min(1) });

/** A deck: its members are the finds naming it, in content order; `plantedCount` of them are planted each iteration. */
export const DeckSchema = z.strictObject({ id: snakeId, phaseId: z.number().int().min(0), plantedCount: z.number().int() });

/**
 * A sign a planted find carries. With no `outcomes` it is taught by the finds that name it (a sprung test, or Inspect
 * on a planted find); with `outcomes` it is taught by those recorded choices instead, and must say so in a learned line
 * of its own (integrity). A find's card states each known tell as present or absent by name; `present` and `absent`
 * say what each reading means, in the lineage's reference.
 */
export const TellSchema = z.strictObject({
  id: snakeId,
  name: z.string().min(3),
  present: z.string().min(10),
  absent: z.string().min(10),
  /** Logged once, when the lineage learns the tell, and listed with it afterwards. */
  learned: z.string().min(20).optional(),
  outcomes: z.array(z.strictObject({ event: z.string().min(1), outcome: snakeId })).min(1).optional(),
  /**
   * How many dodges retire the tell (#671): declines of a find showing it present, once armed. Integrity requires 1 to
   * 5. Read only when a dodge is recorded, so a change moves later dodges and never a saved burn.
   */
  burnAfter: z.number().int().optional(),
  /** Logged once when the tell is retired, and listed with it: what was avoided, and that it stopped being left. */
  retired: z.string().min(20).optional(),
});

const referenceText = { id: snakeId, title: z.string().min(5), text: z.string().min(40) };

/**
 * A reference entry, outside the fiction. Research carries the sources its claims rest on; fiction carries none, so an
 * invented mechanic can never be shown with a citation beside it.
 */
export const ReferenceEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...referenceText, kind: z.literal('research'),
    sources: z.array(z.strictObject({ citation: z.string().min(5), url: z.url() })).min(1) }),
  z.strictObject({ ...referenceText, kind: z.literal('fiction') }),
]);

export const ObservationManifestSchema = z.strictObject({
  decks: z.array(DeckSchema),
  tells: z.array(TellSchema),
  reference: z.array(ReferenceEntrySchema),
});

export type ChoiceRole = z.infer<typeof ChoiceRoleSchema>;
export type FindObservation = z.infer<typeof FindObservationSchema>;
export type Deck = z.infer<typeof DeckSchema>;
export type Tell = z.infer<typeof TellSchema>;
export type ReferenceEntry = z.infer<typeof ReferenceEntrySchema>;
export type ObservationManifest = z.infer<typeof ObservationManifestSchema>;

/** A deck with the finds dealt from it, in content order. */
export interface IndexedDeck extends Deck { members: readonly string[] }

/** The observation manifest as the engine and UI read it. */
export interface ObservationIndex {
  decks: ReadonlyMap<string, IndexedDeck>;
  tells: ReadonlyMap<string, Tell>;
  /** Each find's block, by dilemma id. */
  finds: ReadonlyMap<string, FindObservation>;
  reference: readonly ReferenceEntry[];
}

export const EMPTY_OBSERVATION: ObservationManifest = { decks: [], tells: [], reference: [] };
