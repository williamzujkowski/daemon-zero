/**
 * Save rules for #672 (slice 01 of #666) and #677. The v44 step (written as v43, renumbered past #671) moves the typed breadcrumb into a read-only archive and starts an
 * empty decode record; the v45 step marks every v44 decode held. On load, a decode record play could not have written is refused; a record naming a note content no
 * longer has is dropped; a content change to a note's place changes nothing saved (reviewer U, U8).
 */
import { FIRST_FINDING_LIFE } from '../content/integrityPredecessorNotes';
import type { ContentRegistry } from '../content/registry';
import type { RawSave } from './save';
import type { GameState } from './state';

/** The refusal marker the v45 step writes in place of a `held` key no v44 build wrote; the record schema reports it as written. */
const REFUSED_HELD = 'refused: a v44 record cannot carry held';

/** The longest text the archive holds; the old fields had the same bound. */
export const BREADCRUMB_MAX_CHARS = 1000;

function isRecord(value: unknown): value is RawSave {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const fits = (value: unknown): value is string => typeof value === 'string' && value.length <= BREADCRUMB_MAX_CHARS;
/** An absent field is nothing typed; a present one must be a value the old schema held. */
const absent = (save: RawSave, key: string): boolean => !Object.hasOwn(save, key);

/**
 * The v44 step. `legacy.breadcrumbs` holds the distinct non-blank old values, the inherited (older) one first, and
 * `campaign.predecessorNotes` starts empty. A raw value the old schema could not have held (not a string, though the
 * inherited one may be null; over the bound) is never archived: the archive is written as a refusal marker in place of
 * an array, so the strict schema refuses the save and its message names `legacy.breadcrumbs` (reviewers X N3, Y 3). An absent field archives nothing: the tests' older-version saves are current saves with newer
 * fields removed, and a field no save holds was never typed into. Self-contained: it writes only its own fields.
 */
export function migratePredecessorNotes(save: RawSave): RawSave {
  const inherited = absent(save, 'inheritedMessage') ? null : save.inheritedMessage;
  const current = absent(save, 'deadDropMessage') ? '' : save.deadDropMessage;
  const rest = { ...save };
  delete rest.deadDropMessage;
  delete rest.inheritedMessage;
  const legacy = isRecord(save.legacy) ? save.legacy : {};
  const campaign = { ...(isRecord(save.campaign) ? save.campaign : {}), predecessorNotes: [] };
  const bad = [...(inherited === null || fits(inherited) ? [] : ['inheritedMessage']), ...(fits(current) ? [] : ['deadDropMessage'])];
  // The marker carries only the field names, never the refused value.
  if (bad.length > 0) return { ...rest, legacy: { ...legacy, breadcrumbs: 'refused: ' + bad.join(', ') }, campaign };
  const kept = [inherited, current].filter((text): text is string => typeof text === 'string' && text.trim().length > 0);
  return { ...rest, legacy: { ...legacy, breadcrumbs: [...new Set(kept)] }, campaign };
}

/**
 * The v45 step (#677). Every v44 decode was paid for under slice 01's "free in every later life", so each plain-object
 * record gains `held: true`; past losses are not inferred, since that would read the capped run history and tunable
 * balance at load. A record that already has a `held` key was not written by a v44 build: its value is neither kept nor
 * replaced by a lawful one, but by a refusal marker, so the strict schema refuses the save and its message names the field
 * (design reviewer D2, R6). Anything else is left for the schema to refuse. Self-contained: it writes only `held`.
 */
export function migrateNoteRetention(save: RawSave): RawSave {
  if (!isRecord(save.campaign) || !Array.isArray(save.campaign.predecessorNotes)) return save;
  const records: unknown[] = save.campaign.predecessorNotes.map((record: unknown) => {
    if (!isRecord(record)) return record;
    if (!Object.hasOwn(record, 'held')) return { ...record, held: true };
    // The marker names the type the save held, so the refusal never reports the marker's own string (#666, 7655101030).
    const received: unknown = record.held;
    return { ...record, held: `${REFUSED_HELD} (received ${received === null ? 'null' : typeof received})` };
  });
  return { ...save, campaign: { ...save.campaign, predecessorNotes: records } };
}

/**
 * Why the save must be refused, or null: a note decoded twice, in a life that has not happened, or in the first life,
 * which integrity guarantees finds no note (reviewer X, N2: refused rather than reconciled, because that floor is a fixed
 * rule and no content edit can make such a record lawful). The schema already refuses an iteration below 1 and any answer
 * but null. Nothing here reads tunable content, so a note's own minIteration is not checked: raising it later must not
 * refuse or drop a played decode.
 */
export function predecessorNotesProblem(s: GameState): string | null {
  const ids = s.campaign.predecessorNotes.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) return 'save decodes a predecessor note twice';
  if (s.campaign.predecessorNotes.some((entry) => entry.iteration > s.iteration)) return 'save decodes a predecessor note in an iteration that has not happened';
  if (s.campaign.predecessorNotes.some((entry) => entry.iteration < FIRST_FINDING_LIFE)) return 'save decodes a predecessor note in the first life, which finds none';
  // Only a wipe advances the life. Only a wipe, or a decode at the same place releasing an earlier life's record, sets
  // `held: false`; neither writes the current life (#677, #682), so a note lost in its own decode's life is forged.
  if (s.campaign.predecessorNotes.some((entry) => !entry.held && entry.iteration === s.iteration)) return 'save holds a predecessor note lost in the life that decoded it';
  return null;
}

/** Drops decodes of notes content no longer has. Only an unknown id drops a record. */
export function reconcilePredecessorNotes(s: GameState, reg: ContentRegistry): GameState {
  const known = new Set((reg.lineage.predecessorNotes?.notes ?? []).map((note) => note.id));
  const kept = s.campaign.predecessorNotes.filter((entry) => known.has(entry.id));
  return kept.length === s.campaign.predecessorNotes.length ? s : { ...s, campaign: { ...s.campaign, predecessorNotes: kept } };
}
