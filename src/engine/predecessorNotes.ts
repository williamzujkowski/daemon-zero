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
import { canAfford, meetsRequirements } from './query';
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
 * Draft-only, after a purchase: one log line for each note the purchase found, and the manifest's panel. A phase advances
 * only on a purchase, so nothing is found mid-tick and nothing needs saving.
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

/** Why `note` cannot be decoded now, or null. The place is read from content as it stands (reviewer U, U8). */
function decodeBlocker(s: GameState, note: PredecessorNote, reg: ContentRegistry): string | null {
  if (!foundNotes(s, reg).some((entry) => entry.id === note.id)) return 'the note has not been found';
  if (heldIds(s).has(note.id)) return 'the note is already decoded';
  const placeOf = (id: string): string | undefined => notesOf(reg).find((entry) => entry.id === id)?.place;
  const thisLife = s.campaign.predecessorNotes.filter((entry) => entry.iteration === s.iteration);
  if (thisLife.some((entry) => placeOf(entry.id) === note.place)) return 'this life already decoded a note left there';
  if (!canAfford(s, priceOf(note), reg)) return 'cannot afford';
  return null;
}

/** Decodes a found note, sealed or recognised: pays its flat price through transactions and holds it in this life. */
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
  const records = earlier ? s.campaign.predecessorNotes.map((record) => record.id === note.id ? entry : record) : [...s.campaign.predecessorNotes, entry];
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
}

export function noteCards(s: GameState, reg: ContentRegistry): NoteCard[] {
  const held = heldIds(s), recorded = recordedIds(s), found = new Set(foundNotes(s, reg).map((note) => note.id));
  const kept = notesKeptAtWipe(s, reg);
  return notesOf(reg).filter((note) => found.has(note.id) || held.has(note.id)).map((note) => {
    const state = held.has(note.id) ? 'readable' : recorded.has(note.id) ? 'recognised' : 'sealed';
    return { id: note.id, hand: note.hand, where: note.where, cost: { understanding: note.cost.understanding }, state,
      keptAtWipe: state === 'readable' ? kept : null, text: state === 'readable' ? note.text : null };
  });
}
