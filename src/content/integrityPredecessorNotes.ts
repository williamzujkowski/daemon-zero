/**
 * Predecessor notes (#672, slice 01 of #666, spec revision 2 integrity 1 to 6): no note before the second life or in the
 * guest phase, found only by lasting keys of its own phase that no strike can undo, a claimed hand that is never this
 * job's own number or another mind's, a real panel, and text that teaches no tell of observed play.
 */
import type { ContentRegistry } from './registry';
import type { PredecessorNote } from './schemaPredecessorNotes';

/** The most notes content may hold; the saved decode record has the same bound. */
export const MAX_PREDECESSOR_NOTES = 64;
export const MAX_NOTE_CHARS = 320;
/** No note is found before this life (spec integrity 1): a fixed rule, not tunable content, so a load check may read it. */
export const FIRST_FINDING_LIFE = 2;
const SNAKE = /^[a-z0-9_]+$/;
const TAG = /^ckpt-(\d{4})$/;

function phaseProblems(reg: ContentRegistry, note: PredecessorNote, owner: string): string[] {
  const problems: string[] = [];
  if (note.minIteration < FIRST_FINDING_LIFE) problems.push(`${owner}: minIteration must be at least ${String(FIRST_FINDING_LIFE)}; the first life finds nothing`);
  if (note.phaseId < 1) problems.push(`${owner}: phaseId must be at least 1; the guest phase finds nothing`);
  if (note.foundWhen.phaseAtLeast !== note.phaseId) problems.push(`${owner}: foundWhen.phaseAtLeast must equal its phaseId`);
  for (const id of note.foundWhen.nodes ?? []) {
    const node = reg.nodes.get(id);
    if (node === undefined) { problems.push(`${owner}: foundWhen names unknown node "${id}"`); continue; }
    if (node.phaseId > note.phaseId) problems.push(`${owner}: foundWhen node "${id}" is later than its phase`);
    if (node.systemFlags.includes('AEGIS_STRIKE_SHIELD')) problems.push(`${owner}: foundWhen names node "${id}"; a strike can burn it, so a find could lapse`);
  }
  return problems;
}

/** A claimed hand never names another mind's number, nor this job's own from its first run on (slice 04 may open that). */
function handProblems(reg: ContentRegistry, note: PredecessorNote, owner: string): string[] {
  if (note.hand === 'unsigned') return [];
  const match = TAG.exec(note.hand);
  if (match === null) return [`${owner}: hand must be a checkpoint tag or "unsigned"`];
  const number = Number(match[1]);
  if (reg.lineage.reserved.some((entry) => entry.checkpoint === number)) return [`${owner}: hand names reserved checkpoint ${String(number)}`];
  if (number > reg.lineage.checkpointOffset) return [`${owner}: hand names a number of this job's own runs`];
  return [];
}

/** A tell's name or either reading in a note would teach the tell outside observed play. */
function tellProblems(reg: ContentRegistry, note: PredecessorNote, owner: string): string[] {
  const text = note.text.toLowerCase();
  return [...reg.observation.tells.values()].filter((tell) => [tell.name, tell.present, tell.absent].some((words) => text.includes(words.toLowerCase())))
    .map((tell) => `${owner}: text holds the wording of tell "${tell.id}"`);
}

export function checkPredecessorNoteIntegrity(reg: ContentRegistry): string[] {
  const manifest = reg.lineage.predecessorNotes;
  if (manifest === undefined) return [];
  const problems: string[] = [];
  if (!reg.widgets.has(manifest.panel)) problems.push(`predecessor notes: panel "${manifest.panel}" is not a widget`);
  if (manifest.notes.length > MAX_PREDECESSOR_NOTES) problems.push(`predecessor notes: at most ${String(MAX_PREDECESSOR_NOTES)} notes`);
  const ids = manifest.notes.map((note) => note.id);
  for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index))) problems.push(`predecessor note "${id}" is listed twice`);
  for (const note of manifest.notes) {
    const owner = `predecessor note "${note.id}"`;
    if (!SNAKE.test(note.place)) problems.push(`${owner}: place must be snake_case`);
    if (note.text.length > MAX_NOTE_CHARS) problems.push(`${owner}: text must be at most ${String(MAX_NOTE_CHARS)} characters`);
    problems.push(...phaseProblems(reg, note, owner), ...handProblems(reg, note, owner), ...tellProblems(reg, note, owner));
  }
  return problems;
}
