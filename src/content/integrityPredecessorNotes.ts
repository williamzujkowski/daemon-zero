/**
 * Predecessor notes (#672, slice 01 of #666, spec revision 2 integrity 1 to 6): no note before the second life or in the
 * guest phase, found only by lasting keys of its own phase that no strike can undo, a claimed hand that is never this
 * job's own number or another mind's, a real panel, and text that teaches no tell of observed play. #677 adds what keeps a
 * note at a wipe: each named retention source served by some node, none twice, a keeping node in each note's phase or earlier,
 * and each template filled only with its own placeholders.
 */
import type { ContentRegistry, RegistryNode } from './registry';
import type { NoteKeeper, PredecessorNote, PredecessorNotes } from './schemaPredecessorNotes';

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

/** The tells whose name or either reading `text` holds: such text would teach the tell outside observed play. */
export function tellWordingIn(reg: ContentRegistry, text: string): string[] {
  const lower = text.toLowerCase();
  return [...reg.observation.tells.values()].filter((tell) => [tell.name, tell.present, tell.absent].some((words) => lower.includes(words.toLowerCase())))
    .map((tell) => tell.id);
}

function tellProblems(reg: ContentRegistry, note: PredecessorNote, owner: string): string[] {
  return tellWordingIn(reg, note.text).map((tell) => `${owner}: text holds the wording of tell "${tell}"`);
}

/**
 * Whether a node serves a retention source: raises the floor above the residual scan, or insures Understanding (#677).
 * Exhaustive like the engine's carrierHolds, so a carrier added to the enum fails to typecheck here rather than being
 * read as Understanding cover.
 */
function keeps(reg: ContentRegistry, node: RegistryNode, source: NoteKeeper): boolean {
  switch (source) {
    case 'HARDWARE_FLOOR': return (node.effects.knowledgeRetentionRatio ?? 0) > reg.balance.baseRetentionRatio;
    case 'UNDERSTANDING_COVER': return node.insures?.class === 'UNDERSTANDING';
    default: return unknownCarrier(source);
  }
}

function unknownCarrier(source: never): never {
  throw new Error(`unknown wipe carrier ${String(source)}`);
}

/** What a source no node serves is missing; a Record so every carrier must have its message. */
const UNSERVED: Record<NoteKeeper, string> = {
  HARDWARE_FLOOR: 'predecessor notes: keptAtWipeBy names HARDWARE_FLOOR, but no node raises knowledgeRetentionRatio above baseRetentionRatio',
  UNDERSTANDING_COVER: 'predecessor notes: keptAtWipeBy names UNDERSTANDING_COVER, but no node insures Understanding',
};

/**
 * keptAtWipeBy (#677, integrity 1 to 3): no source twice, each source served by some node, and each note keepable by a node
 * of its phase or earlier, so a life that can find a note can also keep it.
 */
function keeperProblems(reg: ContentRegistry, manifest: PredecessorNotes): string[] {
  const sources = manifest.keptAtWipeBy;
  const problems = [...new Set(sources.filter((source, index) => sources.indexOf(source) !== index))]
    .map((source) => `predecessor notes: keptAtWipeBy lists "${source}" twice`);
  const nodes = [...reg.nodes.values()];
  for (const source of new Set(sources)) {
    if (nodes.some((node) => keeps(reg, node, source))) continue;
    problems.push(UNSERVED[source]);
  }
  for (const note of manifest.notes) {
    if (nodes.some((node) => node.phaseId <= note.phaseId && sources.some((source) => keeps(reg, node, source)))) continue;
    problems.push(`predecessor note "${note.id}": no node that keeps it at a wipe (keptAtWipeBy) is in phase ${String(note.phaseId)} or earlier`);
  }
  return problems;
}

/** The placeholders each template may use (#677, integrity 4): `fmt` would ship any other one as literal text. */
const PLACEHOLDERS: Record<string, readonly string[]> = {
  foundLog: ['hand', 'where', 'cost'], foundLogRecognised: ['hand', 'where', 'cost'], foundLogDecoded: ['hand', 'where'],
  keptLog: ['hand'], lostLog: ['hand'], recognisedLine: [], standingLine: [], readableKeptLine: [], readableLostLine: [],
  'confirmKept.one': ['count'], 'confirmKept.many': ['count'], 'confirmLost.one': ['count'], 'confirmLost.many': ['count'],
};
/** A find line that names a price must state it. */
const NEEDS_COST = ['foundLog', 'foundLogRecognised'];

function templateProblems(manifest: PredecessorNotes): string[] {
  const templates: Record<string, string> = {
    foundLog: manifest.foundLog, foundLogRecognised: manifest.foundLogRecognised, foundLogDecoded: manifest.foundLogDecoded,
    keptLog: manifest.keptLog, lostLog: manifest.lostLog, recognisedLine: manifest.recognisedLine, standingLine: manifest.standingLine,
    readableKeptLine: manifest.readableKeptLine, readableLostLine: manifest.readableLostLine,
    'confirmKept.one': manifest.confirmKept.one, 'confirmKept.many': manifest.confirmKept.many,
    'confirmLost.one': manifest.confirmLost.one, 'confirmLost.many': manifest.confirmLost.many,
  };
  const problems: string[] = [];
  for (const [key, text] of Object.entries(templates)) {
    const allowed = PLACEHOLDERS[key] ?? [];
    const used = [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '');
    const listed = allowed.length === 0 ? 'none' : allowed.map((name) => '{' + name + '}').join(', ');
    for (const name of new Set(used.filter((entry) => !allowed.includes(entry)))) {
      problems.push(`predecessor notes: ${key} uses {${name}}, which it does not fill (allowed: ${listed})`);
    }
    if (NEEDS_COST.includes(key) && !used.includes('cost')) problems.push(`predecessor notes: ${key} must name {cost}`);
  }
  return problems;
}

export function checkPredecessorNoteIntegrity(reg: ContentRegistry): string[] {
  const manifest = reg.lineage.predecessorNotes;
  if (manifest === undefined) return [];
  const problems: string[] = [...keeperProblems(reg, manifest), ...templateProblems(manifest)];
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
