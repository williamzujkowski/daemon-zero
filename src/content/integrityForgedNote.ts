/**
 * The forged note (#696, spec revision 3 integrity 1 to 7): its templates fill exactly their own placeholders, taking it up
 * only costs, its place holds the two lead notes it lies about, it waits for a struck life that held one, its composed text
 * fits a card, no new string teaches a tell, and no genuine note talks like a log, which only the forgery does.
 */
import type { ContentRegistry } from './registry';
import { EffectPayloadSchema } from './schema';
import type { ForgedNote, PredecessorNotes } from './schemaPredecessorNotes';
import { MAX_NOTE_CHARS, tellWordingIn } from './integrityPredecessorNotes';

/** A struck life that held a note found from life 2 comes before the forgery: life 3 at the earliest. */
export const FIRST_FORGED_LIFE = 3;
/** The longest hand the length rule allows for: a 6-digit checkpoint, beyond iteration 99,000. */
const LONG_HAND = 'ckpt-' + '9'.repeat(6);
/** Spoken only by the forgery (integrity 7): a note "written from your logs" sounds like logs. */
const LOG_WORDING = ['Phase ', 'in the hand of'];
const TAKE_UP_KEYS = ['aegisLockDelta', 'logText', 'logCategory'];

const PLACEHOLDERS: Record<string, readonly string[]> = {
  trueHeld: ['held'], trueEnding: ['phase'], lie: ['other'], foundLog: ['hand', 'where'], takeUpLabel: ['other', 'hand'],
  outcomeLine: ['held'], 'takeUp.logText': ['hand'], discardLabel: [], blockedLine: [],
};

function templatesOf(forged: ForgedNote): Record<string, string> {
  return { trueHeld: forged.trueHeld, trueEnding: forged.trueEnding, lie: forged.lie, foundLog: forged.foundLog, takeUpLabel: forged.takeUpLabel,
    outcomeLine: forged.outcomeLine, 'takeUp.logText': forged.takeUp.logText, discardLabel: forged.discardLabel, blockedLine: forged.blockedLine };
}

const listed = (names: readonly string[]): string => names.length === 0 ? 'none' : names.map((name) => '{' + name + '}').join(', ');

/** Rule 1: exactly the placeholders each template fills, so a typo never ships as literal text and no clause loses its fact. */
function placeholderProblems(forged: ForgedNote): string[] {
  return Object.entries(templatesOf(forged)).flatMap(([key, text]) => {
    const want = PLACEHOLDERS[key] ?? [];
    const used = [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? ''))].sort();
    return used.join() === [...want].sort().join() ? [] : [`forged note: ${key} must use exactly ${listed(want)} (found: ${listed(used)})`];
  });
}

/** Rule 2: a positive lock rise, its log line and category; every other field at its default. */
function costProblems(forged: ForgedNote): string[] {
  const problems: string[] = [];
  if (forged.takeUp.aegisLockDelta <= 0) problems.push('forged note: takeUp.aegisLockDelta must be above 0');
  const defaults: Record<string, unknown> = EffectPayloadSchema.parse({ logText: forged.takeUp.logText });
  for (const [key, value] of Object.entries(forged.takeUp)) {
    if (TAKE_UP_KEYS.includes(key) || JSON.stringify(value) === JSON.stringify(defaults[key])) continue;
    problems.push(`forged note: takeUp may set only aegisLockDelta, logText and logCategory (sets ${key})`);
  }
  return problems;
}

/** Rules 3 to 5: the place and its two lead notes, the first life it can reach, and the longest composed text. */
function placeProblems(manifest: PredecessorNotes, forged: ForgedNote): string[] {
  const problems: string[] = [];
  const leads = manifest.notes.filter((note) => note.place === forged.place && note.payload === 'lead');
  if (leads.length !== 2) problems.push(`forged note: place "${forged.place}" must hold exactly two lead notes (holds ${String(leads.length)})`);
  if (forged.minIteration < FIRST_FORGED_LIFE) problems.push(`forged note: minIteration must be at least ${String(FIRST_FORGED_LIFE)}; it needs a struck life that held a note found from life 2`);
  const phase = String(Math.max(0, ...leads.map((note) => note.phaseId)));
  const length = [forged.trueHeld.replaceAll('{held}', LONG_HAND), forged.trueEnding.replaceAll('{phase}', phase), forged.lie.replaceAll('{other}', LONG_HAND)].join(' ').length;
  if (length > MAX_NOTE_CHARS) problems.push(`forged note: the composed text must be at most ${String(MAX_NOTE_CHARS)} characters with 11-character hands (is ${String(length)})`);
  return problems;
}

export function checkForgedNoteIntegrity(reg: ContentRegistry): string[] {
  const manifest = reg.lineage.predecessorNotes;
  if (manifest === undefined) return [];
  // Rule 7 holds whether or not a forgery ships: the voice is kept for it.
  const problems = manifest.notes.filter((note) => LOG_WORDING.some((words) => note.text.includes(words)))
    .map((note) => `predecessor note "${note.id}": text must not say "Phase " or "in the hand of"; only the forgery talks like a log`);
  const forged = manifest.forged;
  const strings: Record<string, string> = { standingLine: manifest.standingLine, ...(forged === undefined ? {} : templatesOf(forged)) };
  for (const [key, text] of Object.entries(strings)) problems.push(...tellWordingIn(reg, text).map((tell) => `forged note: ${key} holds the wording of tell "${tell}"`));
  if (forged === undefined) return problems;
  return [...placeholderProblems(forged), ...costProblems(forged), ...placeProblems(manifest, forged), ...problems];
}
