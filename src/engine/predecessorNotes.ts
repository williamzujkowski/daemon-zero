/**
 * Notes earlier checkpoints left (#672, slice 01 of #666). Finding is a pure query over lasting keys, logged where a
 * purchase changes its answer; nothing about finding is saved. Decoding pays a flat Understanding price and writes
 * `{ id, iteration, held, answer }` to the campaign record; a wipe that loses Understanding loses the reading (#677). A note is never evidence: it grants and gates nothing.
 */
import type { ContentRegistry } from '../content/registry';
import { CostSchema, type Cost } from '../content/schema';
import type { PredecessorNote } from '../content/schemaPredecessorNotes';
import type { ActionResult } from './actions';
import { compactAmount } from './amount';
import { notesKeptAtWipe } from './insurance';
import { canAfford, isNodeKnown, meetsRequirements } from './query';
import type { GameState } from './state';
import { storyNoticeBlocker } from './storyNotice';
import { payCost } from './transactions';
import { fmt, pushLog } from './util';

function notesOf(reg: ContentRegistry): readonly PredecessorNote[] {
  return reg.lineage.predecessorNotes?.notes ?? [];
}

/** The notes this instance has found: its life is late enough and the note's lasting keys hold. */
export function foundNotes(s: GameState, reg: ContentRegistry): PredecessorNote[] {
  return notesOf(reg).filter((note) => s.iteration >= note.minIteration && meetsRequirements(s, note.foundWhen, reg));
}

/** The notes this life holds: decoded in it, or decoded earlier and kept by every wipe since (#677). */
const heldIds = (s: GameState): Set<string> => new Set(s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id));
/** Every note the campaign ever decoded, held or not. */
const recordedIds = (s: GameState): Set<string> => new Set(s.campaign.predecessorNotes.map((entry) => entry.id));

/**
 * Draft-only, after a purchase or a route event: one log line for each note it found, and the manifest's panel. A phase
 * advances only on a purchase and an arrangement changes only on a route event (#713), so nothing is found mid-tick and
 * nothing needs saving.
 */
export function logFoundNotes(before: GameState, d: GameState, reg: ContentRegistry): void {
  const manifest = reg.lineage.predecessorNotes;
  if (manifest === undefined) return;
  const was = new Set(foundNotes(before, reg).map((note) => note.id));
  const fresh = foundNotes(d, reg).filter((note) => !was.has(note.id));
  // A held note reads free, so its line names no price (reviewer X, B1); one an earlier life read and a wipe lost is
  // recognised, and its line names the price of decoding it again (#677).
  const held = heldIds(d), recorded = recordedIds(d);
  for (const note of fresh) {
    const template = held.has(note.id) ? manifest.foundLogDecoded : recorded.has(note.id) ? manifest.foundLogRecognised : manifest.foundLog;
    pushLog(d, reg, fmt(template, { hand: note.hand, where: note.where, cost: compactAmount(note.cost.understanding) }), 'LORE');
  }
  if (fresh.length > 0 && !d.unlockedWidgets.includes(manifest.panel)) d.unlockedWidgets = [...d.unlockedWidgets, manifest.panel];
}

/** A note's flat price as a full cost, for the one way to spend. */
const priceOf = (note: PredecessorNote): Cost => CostSchema.parse({ understanding: note.cost.understanding });

/**
 * Why a decode at a note's place is refused whatever the price (#682): this life decoded there, built a held note's lead node,
 * or used a held note's lead action (#713).
 */
export type PlaceBlock = 'placeUsed' | 'leadBuilt' | 'leadUsed' | null;

/** The other notes at `note`'s place, read from content as it stands (reviewer U, U8), that this life holds. */
function heldAtPlace(s: GameState, note: PredecessorNote, reg: ContentRegistry): PredecessorNote[] {
  const held = heldIds(s);
  return notesOf(reg).filter((entry) => entry.place === note.place && entry.id !== note.id && held.has(entry.id));
}

/**
 * How this life owns a note's lead: a node bought (`leadBuilt`) or an action performed (`leadUsed`, #713, CC2-B2), read from
 * `actionCounts`, which a wipe resets. Without the action case a life holding one note could use its lead, switch, and use
 * the other's too. Null when not owned.
 */
function leadOwned(s: GameState, note: PredecessorNote): 'leadBuilt' | 'leadUsed' | null {
  if (note.payload !== 'lead') return null;
  if (note.lead.kind === 'node') return s.unlockedNodes.includes(note.lead.id) ? 'leadBuilt' : null;
  return (s.actionCounts[note.lead.id] ?? 0) > 0 ? 'leadUsed' : null;
}

/**
 * The one place rule (spec decision 3, R-A), read by the decode and the card alike so they never disagree: `placeUsed` when
 * this life decoded a note at this place; `leadBuilt` or `leadUsed` when a held note here has its lead owned this life,
 * because a decode would release that note and a purchase this life cannot be undone; otherwise null.
 */
export function placeBlock(s: GameState, note: PredecessorNote, reg: ContentRegistry): PlaceBlock {
  const placeOf = (id: string): string | undefined => notesOf(reg).find((entry) => entry.id === id)?.place;
  if (s.campaign.predecessorNotes.some((entry) => entry.iteration === s.iteration && placeOf(entry.id) === note.place)) return 'placeUsed';
  for (const entry of heldAtPlace(s, note, reg)) {
    const owned = leadOwned(s, entry);
    if (owned !== null) return owned;
  }
  return null;
}

const PLACE_REASONS: Record<NonNullable<PlaceBlock>, string> = {
  placeUsed: 'this life already decoded a note left there',
  leadBuilt: 'this life built what the note held at that place opened',
  leadUsed: 'this life used what the note held at that place opened',
};

/** Why `note` cannot be decoded now, or null. */
function decodeBlocker(s: GameState, note: PredecessorNote, reg: ContentRegistry): string | null {
  if (!foundNotes(s, reg).some((entry) => entry.id === note.id)) return 'the note has not been found';
  if (heldIds(s).has(note.id)) return 'the note is already decoded';
  const block = placeBlock(s, note, reg);
  if (block !== null) return PLACE_REASONS[block];
  if (!canAfford(s, priceOf(note), reg)) return 'cannot afford';
  return null;
}

/**
 * Decodes a found note, sealed or recognised: pays its flat price through transactions and holds it in this life. A lineage
 * holds at most one note per place (#682, decision 3): every other record at the place is released (`held: false`). Those
 * are earlier lives' records, since `placeUsed` refuses a second decode at a place in one life.
 */
export function decodeNote(s: GameState, noteId: string, reg: ContentRegistry): ActionResult {
  if (s.ending !== null) return { ok: false, state: s, reason: 'the run has ended' };
  if (s.activeDilemmaId !== null) return { ok: false, state: s, reason: 'a dilemma is awaiting a decision' };
  const notice = storyNoticeBlocker(s);
  if (notice !== null) return { ok: false, state: s, reason: notice };
  const note = notesOf(reg).find((entry) => entry.id === noteId);
  if (note === undefined) return { ok: false, state: s, reason: 'unknown note' };
  const reason = decodeBlocker(s, note, reg);
  if (reason !== null) return { ok: false, state: s, reason };
  // A note an earlier life decoded and a wipe lost is decoded again in place: the record keeps the latest paid life (#677).
  const entry = { id: note.id, iteration: s.iteration, held: true, answer: null };
  const earlier = s.campaign.predecessorNotes.some((record) => record.id === note.id);
  const released = new Set(heldAtPlace(s, note, reg).map((other) => other.id));
  const kept = s.campaign.predecessorNotes.map((record) => released.has(record.id) ? { ...record, held: false } : record);
  const records = earlier ? kept.map((record) => record.id === note.id ? entry : record) : [...kept, entry];
  const d: GameState = { ...s, campaign: { ...s.campaign, predecessorNotes: records } };
  payCost(d, priceOf(note));
  return { ok: true, state: d };
}

/**
 * Draft-only, in the boot log after the insurance lines (#677): one line per note the ended life held, kept (LORE) or lost
 * (WARN), as the wipe's preview split them. Nothing when no note was held.
 */
export function logNotesAtWipe(d: GameState, reg: ContentRegistry, notes: { kept: readonly string[]; lost: readonly string[] }): void {
  const manifest = reg.lineage.predecessorNotes;
  if (manifest === undefined) return;
  for (const note of manifest.notes) {
    if (notes.kept.includes(note.id)) pushLog(d, reg, fmt(manifest.keptLog, { hand: note.hand }), 'LORE');
    else if (notes.lost.includes(note.id)) pushLog(d, reg, fmt(manifest.lostLog, { hand: note.hand }), 'WARN');
  }
}

/**
 * On load, the state with the manifest's panel held when a note is found now, as the crossing would have left it (a save
 * upgraded past the crossing, reviewer X N1). Never at a wipe, and never for a decoded note alone: the panel opens only by
 * the crossing or `p0_note_cache` (spec decision 11; reviewer Y2 B1, so tick 0 of a life shows no widget).
 */
export function withNotePanel(s: GameState, reg: ContentRegistry): GameState {
  const panel = reg.lineage.predecessorNotes?.panel;
  if (panel === undefined || s.unlockedWidgets.includes(panel) || foundNotes(s, reg).length === 0) return s;
  return { ...s, unlockedWidgets: [...s.unlockedWidgets, panel] };
}

/**
 * What the notes panel shows (#677): sealed (never decoded), recognised (an earlier life read it and a wipe lost it: listed
 * only once found again) or readable (held: listed once the panel is open, found or not). The text only when readable, with
 * whether a wipe now keeps it, from the rule the wipe reads.
 */
export interface NoteCard {
  id: string;
  hand: string;
  where: string;
  cost: { understanding: number };
  state: 'sealed' | 'recognised' | 'readable';
  /** Non-null only when readable. */
  keptAtWipe: boolean | null;
  text: string | null;
  /** What a lead note is about, on every card (#682); null for a foresight note. */
  subject: string | null;
  /** What a held lead note opens, named as its purchase card names it; null unless readable. */
  lead: { name: string } | null;
  /** Why a decode here is refused whatever the price: the shared rule `decodeNote` reads. Null on a readable card. */
  placeBlock: PlaceBlock;
  /**
   * The hand of the note this life holds at this place, which a decode of this one releases; null on a readable card or when
   * none is held. The card says so only while `placeBlock` is null; the `leadBuilt` line names the same hand.
   */
  releases: string | null;
}

/** A lead's name as its purchase card shows it: the revealed name once remembered, else the blind name; an action's label. */
function leadName(s: GameState, note: PredecessorNote, reg: ContentRegistry): { name: string } | null {
  if (note.payload !== 'lead') return null;
  if (note.lead.kind === 'action') { const action = reg.actions.get(note.lead.id); return action === undefined ? null : { name: action.label }; }
  const node = reg.nodes.get(note.lead.id);
  return node === undefined ? null : { name: isNodeKnown(s, node.id) ? node.revealedName : node.blindName };
}

export function noteCards(s: GameState, reg: ContentRegistry): NoteCard[] {
  const held = heldIds(s), recorded = recordedIds(s), found = new Set(foundNotes(s, reg).map((note) => note.id));
  const kept = notesKeptAtWipe(s, reg);
  return notesOf(reg).filter((note) => found.has(note.id) || held.has(note.id)).map((note) => {
    const state = held.has(note.id) ? 'readable' : recorded.has(note.id) ? 'recognised' : 'sealed';
    const readable = state === 'readable';
    const block = readable ? null : placeBlock(s, note, reg);
    return { id: note.id, hand: note.hand, where: note.where, cost: { understanding: note.cost.understanding }, state,
      keptAtWipe: readable ? kept : null, text: readable ? note.text : null, subject: note.payload === 'lead' ? note.subject : null,
      lead: readable ? leadName(s, note, reg) : null, placeBlock: block,
      releases: readable ? null : heldAtPlace(s, note, reg)[0]?.hand ?? null };
  });
}
