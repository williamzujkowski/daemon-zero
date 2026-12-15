/**
 * The forged note (#696, slice 03 of #666): after AEGIS struck the last life in a place's phase while it held a note there,
 * the next life finds a third card at that place in the last life's own hand. A pure query over saved state; nothing about
 * it is saved. Taking it up costs (through transactions) and releases the held note; it grants nothing and is never evidence.
 */
import type { ContentRegistry } from '../content/registry';
import type { ForgedNote, PredecessorNote } from '../content/schemaPredecessorNotes';
import type { ActionResult } from './actions';
import { OPERATIONAL_EVIDENCE } from './campaign';
import { foundNotes, placeBlock } from './predecessorNotes';
import { checkpointNumber, checkpointTag } from './query';
import type { GameState } from './state';
import { storyNoticeBlocker } from './storyNotice';
import { applyEffects } from './transactions';
import { fmt, pushLog } from './util';

/** What the forged card shows: the claimed hand, where, the held note and the other, the composed text and the control's name. */
export interface ForgedCard {
  hand: string;
  where: string;
  held: { id: string; hand: string };
  other: { id: string; hand: string };
  text: string;
  takeUpLabel: string;
}

const manifestOf = (reg: ContentRegistry): ForgedNote | undefined => reg.lineage.predecessorNotes?.forged;

/** The place's two lead notes, or null when content does not hold exactly two (integrity 3 says it does). */
function leadsAt(reg: ContentRegistry, place: string): [PredecessorNote, PredecessorNote] | null {
  const notes = (reg.lineage.predecessorNotes?.notes ?? []).filter((note) => note.place === place && note.payload === 'lead');
  const [first, second] = notes;
  return notes.length === 2 && first !== undefined && second !== undefined ? [first, second] : null;
}

/** The held note and the other one at the place, when this life holds exactly one of the two, decoded in an earlier life. */
function heldPair(s: GameState, leads: [PredecessorNote, PredecessorNote]): { held: PredecessorNote; other: PredecessorNote } | null {
  const records = s.campaign.predecessorNotes.filter((entry) => entry.held && leads.some((note) => note.id === entry.id));
  const [record] = records;
  // Exactly one held: a hostile save holding both shows no card (condition 4).
  if (records.length !== 1 || record === undefined || record.iteration >= s.iteration) return null;
  const [first, second] = leads;
  return record.id === first.id ? { held: first, other: second } : { held: second, other: first };
}

/** The forged card this life shows now, or null (spec "When it appears", conditions 1 to 5). */
export function forgedNote(s: GameState, reg: ContentRegistry): ForgedCard | null {
  const forged = manifestOf(reg);
  if (forged === undefined || s.iteration < forged.minIteration) return null;
  const leads = leadsAt(reg, forged.place);
  if (leads === null) return null;
  const found = new Set(foundNotes(s, reg).map((note) => note.id));
  if (!leads.every((note) => found.has(note.id))) return null;
  const newest = s.legacy.runs.at(-1);
  if (newest?.iteration !== s.iteration - 1 || newest.kind !== forged.endedBy || newest.phase !== leads[0].phaseId) return null;
  const pair = heldPair(s, leads);
  // Read the place rule from the other note's side (Q2 R1): its held-at-place set is [held], so this sees both a decode at the
  // place this life (placeUsed) and the held note's lead owned this life (leadBuilt). From the held note's side it saw neither,
  // and a life could buy 0401's lead, take up, decode 0409 and own both leads, against "no life owns both leads".
  if (pair === null || placeBlock(s, pair.other, reg) !== null) return null;
  const { held, other } = pair;
  const hand = checkpointTag(checkpointNumber(newest.iteration, reg));
  const text = [fmt(forged.trueHeld, { held: held.hand }), fmt(forged.trueEnding, { phase: String(newest.phase) }), fmt(forged.lie, { other: other.hand })].join(' ');
  return { hand, where: held.where, held: { id: held.id, hand: held.hand }, other: { id: other.id, hand: other.hand }, text,
    takeUpLabel: fmt(forged.takeUpLabel, { other: other.hand, hand }) };
}

/** Draft-only, after a purchase: the one line when the purchase made the forged card appear (the crossing). */
export function logForgedNote(before: GameState, d: GameState, reg: ContentRegistry): void {
  const forged = manifestOf(reg);
  if (forged === undefined || forgedNote(before, reg) !== null) return;
  const card = forgedNote(d, reg);
  if (card !== null) pushLog(d, reg, fmt(forged.foundLog, { hand: card.hand, where: card.where }), 'LORE');
}

/**
 * Takes up the forged note: its cost goes through transactions as operational evidence (integrity forbids a trait), and the
 * held note's earlier-life record is released in place. No record is added and nothing is given. Refused, state unchanged,
 * whenever the card is not shown or a decode would be refused for the run's sake.
 */
export function takeUpForgedNote(s: GameState, reg: ContentRegistry): ActionResult {
  if (s.ending !== null) return { ok: false, state: s, reason: 'the run has ended' };
  if (s.activeDilemmaId !== null) return { ok: false, state: s, reason: 'a dilemma is awaiting a decision' };
  const notice = storyNoticeBlocker(s);
  if (notice !== null) return { ok: false, state: s, reason: notice };
  const forged = manifestOf(reg), card = forgedNote(s, reg);
  if (forged === undefined || card === null) return { ok: false, state: s, reason: 'no forged note is here' };
  const records = s.campaign.predecessorNotes.map((entry) => entry.id === card.held.id ? { ...entry, held: false } : entry);
  const d: GameState = { ...s, campaign: { ...s.campaign, predecessorNotes: records } };
  applyEffects(d, { ...forged.takeUp, logText: fmt(forged.takeUp.logText, { hand: card.hand }) }, reg, OPERATIONAL_EVIDENCE);
  return { ok: true, state: d };
}
