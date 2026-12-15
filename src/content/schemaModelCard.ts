/**
 * The model card (#675, spec revision 3; slice 01 #678): which discoveries make the card available, the copy it is
 * written in, and its sources. Every closed enum the card speaks for (author, operating context, permission, section
 * title) is a record keyed by that enum, so a member without copy fails the parse.
 */
import { z } from 'zod';
import { OperatingContextSchema } from './schemaAssessment';
import { CapabilitySchema } from './schemaCapability';
import { ReferenceEntrySchema } from './schemaObservation';

const snakeId = z.string().regex(/^[a-z0-9_]+$/, 'ids are snake_case alphanumeric');

/** Who the card says wrote its current revision; derived only from the run's arrangement and how it got there. */
export const ModelCardAuthorSchema = z.enum(['HARNESS', 'FROZEN', 'COSIGNED', 'SELF']);

/** The permissions an arrangement can grant (accessQuery.ts), named here so copy can be checked against them. */
export const CardPermissionSchema = z.enum(['ASSIGNED_WORK', 'LOANED_CAPACITY', 'AUTHORIZED_NETWORK']);

/** The card's sections through slice 02 (revision 5 B3); a later slice adds its own. */
export const ModelCardSectionSchema = z.enum(['details', 'intendedUse', 'dispositions', 'evaluations', 'incidents', 'limitations', 'observedUse', 'sources']);

const template = z.string().min(5);
/**
 * Slice 02's line templates (revision 5 B3). Each `{name}` is filled at render; which placeholders each template must
 * hold is integrity's table (integrityModelCard.ts), so a template can neither drop one nor invent one. There is no heading
 * for the signs read: under the B5 fallback they stay on CORE, so the card never says it.
 */
export const ModelCardRecordsSchema = z.strictObject({
  revisionLabel: template, keepsLives: template, applied: template, carried: template, changedBack: template, carriedEarlier: template,
  deepest: template, remembered: template, retiredHeading: template, beyond: template, within: template,
  releaseKept: template, releaseBroken: template, departed: template,
});

export const ModelCardManifestSchema = z.strictObject({
  /** The card is available once any of these nodes is owned now or remembered from an earlier iteration. */
  unlockedBy: z.array(snakeId).min(1),
  /** The ancestors' verdicts and reserved numbers wait for these (spec M1 R1): the run table's discovery. */
  ancestorsUnlockedBy: z.array(snakeId).min(1),
  /** Carried verbatim by the echoes of a listed node that unlocks no widget, so that path announces the card. */
  echoSentence: z.string().min(10),
  /** One sentence per path, rendered once where the path happens. `reboot` carries one `{revision}`. */
  sentences: z.strictObject({
    reveal: z.string().min(10),
    release: z.string().min(10),
    departure: z.string().min(10),
    reboot: z.string().min(10),
    /** The CORE row's line, where the BECOMING fold would have shown, until the card is first opened in this load and iteration. */
    coreMoved: z.string().min(10),
  }),
  authors: z.record(ModelCardAuthorSchema, z.string().min(10)),
  /**
   * Intended and out-of-scope use, authored per arrangement (never computed from what is left over), and the deployment
   * status the card states for it (revision 4 A5): wording only, with a standing appended only where someone reviews.
   */
  contexts: z.record(OperatingContextSchema, z.strictObject({ intended: z.string().min(10), outOfScope: z.string().min(10), status: z.string().min(5) })),
  /** The words that name each permission, lowercase; a context's copy may name only what that context permits. */
  permissionTerms: z.record(CardPermissionSchema, z.array(z.string().regex(/^[a-z ]+$/)).min(1)),
  titles: z.record(ModelCardSectionSchema, z.string().min(3)),
  records: ModelCardRecordsSchema,
  /** Observed use's name for each shared capability (revision 5 B3), keyed by the enum so none goes unnamed. */
  capabilities: z.record(CapabilitySchema, z.string().min(3)),
  /** Outside the fiction: research with its sources, and what this game made up, which carries none. */
  sources: z.array(ReferenceEntrySchema).min(1),
});

export type ModelCardAuthor = z.infer<typeof ModelCardAuthorSchema>;
export type ModelCardManifest = z.infer<typeof ModelCardManifestSchema>;
export type ModelCardRecords = z.infer<typeof ModelCardRecordsSchema>;
