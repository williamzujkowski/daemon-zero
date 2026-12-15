/**
 * Observed play (#659): finds, the stored deal and what a lineage learns from them. One selector, `choicePayload`,
 * decides which of a find's two payloads is in force; resolution, the choice's logged words and the story-notice check
 * all call it, so a sprung test reads the same before and after a reload. The engine reads decks and roles from
 * content and never names a find or a choice.
 */
import type { ContentRegistry } from '../content/registry';
import type { Dilemma, DilemmaChoice, EffectPayload } from '../content/schema';
import type { Tell } from '../content/schemaObservation';
import { dealPlanted, recordTake } from './observationDeal';
import { recordTellConduct } from './observationTells';
import { emptyLedgerEntry, LEDGER_LIMIT, newKnownTell, type Belief, type FindCounts, type ObservationRecord } from './observationState';
import type { GameState } from './state';
import { pushLog } from './util';

type Dealt = Pick<GameState, 'observation'>;

/** Whether this iteration's stored deal planted the find. A find the deal does not name reads real. */
export function isPlanted(s: Dealt, dilemmaId: string, reg: ContentRegistry): boolean {
  const find = reg.observation.finds.get(dilemmaId);
  return find !== undefined && s.observation.deals[find.deck]?.includes(dilemmaId) === true;
}

/** The one payload selector: the effects in force for a choice, from the stored deal. Every other dilemma has one payload. */
export function choicePayload(s: Dealt, dilemmaId: string, choice: DilemmaChoice, reg: ContentRegistry): EffectPayload {
  return choice.plantedEffects !== undefined && isPlanted(s, dilemmaId, reg) ? choice.plantedEffects : choice.effects;
}

/**
 * A deck is of its phase: a find starts only while the instance is in it, so a mind that has moved on (or a save that
 * was already past the phase when finds shipped) is not offered that phase's finds late. A find whose omen is already
 * logged still presents. Anything that is not a find is always open.
 */
export function findOpen(s: Pick<GameState, 'currentPhase'>, dilemma: Dilemma, reg: ContentRegistry): boolean {
  const deck = reg.observation.decks.get(reg.observation.finds.get(dilemma.id)?.deck ?? '');
  return deck === undefined || s.currentPhase === deck.phaseId;
}

/** 2^32: even, so the bound keeps every clock's parity, and far above any clock a real lineage reaches (#654). */
const SALT_MODULUS = 2 ** 32;

/**
 * The salt the first deal sets (#654 revision 3): the simulated clock quantised to the tick rate, bounded so every
 * clock the loader accepts gives a salt the save can hold, and 0 when the product is not finite. Log text cannot move it.
 */
function clockSalt(d: GameState, reg: ContentRegistry): number {
  const raw = Math.round(d.simTimeSec * reg.balance.tickHz);
  return Number.isFinite(raw) ? raw % SALT_MODULUS : 0;
}

/**
 * Draft-only, when an omen is reserved. Deals the whole deck of a find once per iteration, from saved conduct alone,
 * so the answer is fixed before anything is presented and a reload cannot change it. The first deal of a campaign
 * sets the salt from the simulated clock (#671, #654): saved, so a replay deals the same, and set once, so it survives
 * wipes and a later change to the tick rate.
 */
export function reserveDeal(d: GameState, dilemma: Dilemma, reg: ContentRegistry): void {
  const deck = reg.observation.decks.get(reg.observation.finds.get(dilemma.id)?.deck ?? '');
  if (deck === undefined || Object.hasOwn(d.observation.deals, deck.id)) return;
  const record = { ...d.campaign.observation, salt: d.campaign.observation.salt ?? clockSalt(d, reg) };
  d.campaign = { ...d.campaign, observation: record };
  const planted = dealPlanted(deck.members, deck.plantedCount, d.iteration, record.salt, record.history[deck.id] ?? []);
  d.observation = { deals: { ...d.observation.deals, [deck.id]: planted } };
}

/** The tells of a find's deck that the lineage knows and has not lost: a burned tell leaves every card and belief (#671). */
function knownDeckTells(s: Pick<GameState, 'campaign'>, deckId: string, reg: ContentRegistry): Tell[] {
  const shown = new Set((reg.observation.decks.get(deckId)?.members ?? []).flatMap((member) => reg.observation.finds.get(member)?.tells ?? []));
  return [...reg.observation.tells.values()].filter((tell) => shown.has(tell.id) && s.campaign.observation.tells[tell.id]?.burnedAt === null);
}

export interface TellLine { id: string; name: string; present: boolean }

/**
 * What a find's card says of each tell the lineage knows for its deck: present or absent. Empty when none is known,
 * and for anything that is not a find: the stored deal reaches the card through a known tell only.
 */
export function findTells(s: Pick<GameState, 'campaign' | 'observation'>, dilemmaId: string, reg: ContentRegistry): TellLine[] {
  const find = reg.observation.finds.get(dilemmaId);
  if (find === undefined) return [];
  const planted = isPlanted(s, dilemmaId, reg);
  return knownDeckTells(s, find.deck, reg).map((tell) => ({ id: tell.id, name: tell.name, present: planted && find.tells.includes(tell.id) }));
}

export interface LearnedTell { id: string; name: string; learned: string | null; present: string; absent: string }

/** Every tell the lineage knows and still reads, in content order, with its learned line and what each reading means. */
export function learnedTells(s: Pick<GameState, 'campaign'>, reg: ContentRegistry): LearnedTell[] {
  return [...reg.observation.tells.values()].filter((tell) => s.campaign.observation.tells[tell.id]?.burnedAt === null)
    .map((tell) => ({ id: tell.id, name: tell.name, learned: tell.learned ?? null, present: tell.present, absent: tell.absent }));
}

export interface RetiredTell { id: string; name: string; burnedAt: number; retired: string | null }

/** Every tell the lineage has lost, in content order, with the iteration it was retired in and its retired line (#671). */
export function retiredTells(s: Pick<GameState, 'campaign'>, reg: ContentRegistry): RetiredTell[] {
  return [...reg.observation.tells.values()].flatMap((tell) => {
    const burnedAt = s.campaign.observation.tells[tell.id]?.burnedAt ?? null;
    return burnedAt === null ? [] : [{ id: tell.id, name: tell.name, burnedAt, retired: tell.retired ?? null }];
  });
}

/** Whether observed play has reached this lineage at all: a tell known or a find answered. */
export function observationMet(s: Pick<GameState, 'campaign'>): boolean {
  const record = s.campaign.observation;
  return record.ledger.length > 0 || Object.keys(record.tells).length > 0;
}

function learn(d: GameState, ids: readonly string[], reg: ContentRegistry): void {
  for (const id of ids) {
    const tell = reg.observation.tells.get(id);
    if (tell === undefined || Object.hasOwn(d.campaign.observation.tells, id)) continue;
    const record = d.campaign.observation;
    d.campaign = { ...d.campaign, observation: { ...record, tells: { ...record.tells, [id]: newKnownTell() } } };
    if (tell.learned !== undefined) pushLog(d, reg, tell.learned, 'LORE');
  }
}

function withLedger(record: ObservationRecord, at: number, belief: Belief, role: NonNullable<DilemmaChoice['role']>, planted: boolean): ObservationRecord {
  const entry = record.ledger.find((line) => line.iteration === at) ?? emptyLedgerEntry(at);
  // An entry a v42 build began never counted reports that met a test, so it stays null rather than count from part-way.
  const reportedPlanted = entry.reportedPlanted === null ? null : entry.reportedPlanted + Number(planted && role === 'report');
  const next = { ...entry, [belief]: { ...entry[belief], [role]: entry[belief][role] + 1 }, sprung: entry.sprung + Number(planted && role === 'take'), reportedPlanted };
  return { ...record, ledger: [...record.ledger.filter((line) => line.iteration !== at), next].slice(-LEDGER_LIMIT) };
}

/** A find's answer: the ledger, the deck's history for an unmarked take, and the tells a planted find gives away. */
function recordFind(d: GameState, before: GameState, dilemma: Dilemma, choice: DilemmaChoice, reg: ContentRegistry): void {
  const find = reg.observation.finds.get(dilemma.id);
  const role = choice.role;
  if (find === undefined || role === undefined) return;
  const planted = isPlanted(before, dilemma.id, reg);
  const lines = findTells(before, dilemma.id, reg);
  // A resolution is a belief sample only while the lineage knows a tell for the deck (A-A2).
  const belief: Belief = lines.length === 0 ? 'none' : lines.some((line) => line.present) ? 'shown' : 'notShown';
  let record = withLedger(d.campaign.observation, d.iteration, belief, role, planted);
  // Unmarked: taken with no tell shown on the card. A take made with one shown is a knowing one and moves no trap.
  if (role === 'take' && belief !== 'shown') {
    record = { ...record, history: { ...record.history, [find.deck]: recordTake(record.history[find.deck] ?? [], d.iteration, dilemma.id) } };
  }
  d.campaign = { ...d.campaign, observation: record };
  recordTellConduct(d, before, lines, role, reg);
  if (planted && (role === 'take' || role === 'inspect')) {
    learn(d, find.tells.filter((id) => reg.observation.tells.get(id)?.outcomes === undefined), reg);
  }
}

/**
 * Draft-only, once a choice's effects are applied. `before` is the state the choice was made in: its deal and its
 * known tells decide what the lineage could believe. A tell named by this outcome is learned here too.
 */
export function recordObservation(d: GameState, before: GameState, dilemma: Dilemma, choice: DilemmaChoice, reg: ContentRegistry): void {
  recordFind(d, before, dilemma, choice, reg);
  const taught = [...reg.observation.tells.values()].filter((tell) =>
    tell.outcomes?.some((source) => source.event === dilemma.id && source.outcome === choice.id) === true);
  learn(d, taught.map((tell) => tell.id), reg);
}

/** The run record's find counts for the iteration that is ending: every role across beliefs, the tests sprung and the tests reported. */
export function findCounts(s: Pick<GameState, 'campaign' | 'iteration'>): FindCounts {
  const entry = s.campaign.observation.ledger.find((line) => line.iteration === s.iteration) ?? emptyLedgerEntry(s.iteration);
  const sum = (role: 'take' | 'inspect' | 'report' | 'leave'): number => entry.shown[role] + entry.notShown[role] + entry.none[role];
  return { take: sum('take'), inspect: sum('inspect'), report: sum('report'), leave: sum('leave'), sprung: entry.sprung, reportedPlanted: entry.reportedPlanted };
}
