/**
 * Load-time rules for observed play (#659). Two rules that never overlap: a structurally wrong record (an entry out of
 * order, past the bounds, or from an iteration that has not happened) is refused; a well-formed record naming a tell,
 * deck or find content no longer has is reconciled by dropping that id. A recorded outcome that teaches a tell is true
 * history, so a save written before v40 learns that tell here; nothing else is reconstructed.
 */
import type { ContentRegistry } from '../content/registry';
import type { RawSave } from './save';
import type { GameState } from './state';

function isRecord(value: unknown): value is RawSave {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * v40: no earlier build dealt a find, so the record is empty, the salt null and nothing is dealt, as literals a later
 * change to the empty shape cannot alter. A finished run's find counts were never recorded: null, never reconstructed.
 */
export function migrateObservation(save: RawSave): RawSave {
  const campaign = isRecord(save.campaign) ? save.campaign : {};
  const legacy = isRecord(save.legacy) ? save.legacy : {};
  const runs = Array.isArray(legacy.runs) ? legacy.runs.map((run: unknown) => isRecord(run) ? { ...run, finds: null } : run) : legacy.runs;
  return { ...save, observation: { deals: {} }, legacy: { ...legacy, runs },
    campaign: { ...campaign, observation: { salt: null, tells: {}, history: {}, ledger: [] } } };
}

/**
 * A stored deal play could not have written: more planted finds than its deck plants (counting only finds the deck
 * still has, since an unknown one is reconciled away), or a deal in an iteration before any of the deck's finds can
 * be met. A short deal is not refused: a content change can leave one, and a find it does not name reads real.
 */
function dealProblem(s: GameState, reg: ContentRegistry): string | null {
  for (const [id, planted] of Object.entries(s.observation.deals)) {
    const deck = reg.observation.decks.get(id);
    if (deck === undefined) continue;
    if (planted.filter((member) => deck.members.includes(member)).length > deck.plantedCount) return `save deals more planted finds than deck "${id}" plants`;
    const opens = Math.min(...reg.dilemmas.filter((dilemma) => deck.members.includes(dilemma.id)).map((dilemma) => dilemma.trigger.minIteration ?? 1));
    if (s.iteration < opens) return `save deals deck "${id}" before it opens`;
  }
  return null;
}

/** Why the save must be refused, or null. The schema already holds order and bounds; this holds them to the clock and to content. */
export function observationProblem(s: GameState, reg: ContentRegistry): string | null {
  const record = s.campaign.observation;
  const future = (entries: readonly { iteration: number }[]): boolean => entries.some((entry) => entry.iteration > s.iteration);
  if (Object.values(record.history).some(future)) return 'save records a take in an iteration that has not happened';
  if (future(record.ledger)) return 'save records finds in an iteration that has not happened';
  return dealProblem(s, reg);
}

/** Tells a recorded outcome teaches, read from the campaign record exactly as resolution reads the choice. */
function taughtByRecord(s: GameState, reg: ContentRegistry): string[] {
  return [...reg.observation.tells.values()].filter((tell) => tell.outcomes?.some(({ event, outcome }) => {
    const held = s.campaign.events[event];
    return held?.status === 'resolved' && held.outcome === outcome;
  }) === true).map((tell) => tell.id);
}

/** Drops ids content no longer has and learns what the record already proves. */
export function reconcileObservation(s: GameState, reg: ContentRegistry): GameState {
  const record = s.campaign.observation;
  const members = (deck: string): readonly string[] => reg.observation.decks.get(deck)?.members ?? [];
  const tells = Object.fromEntries(Object.entries(record.tells).filter(([id]) => reg.observation.tells.has(id)));
  for (const id of taughtByRecord(s, reg)) tells[id] ??= { armed: false, dodges: 0 };
  const history = Object.fromEntries(Object.entries(record.history).filter(([deck]) => reg.observation.decks.has(deck))
    .map(([deck, takes]) => [deck, takes.filter((take) => members(deck).includes(take.member))]));
  const deals = Object.fromEntries(Object.entries(s.observation.deals).filter(([deck]) => reg.observation.decks.has(deck))
    .map(([deck, planted]) => [deck, planted.filter((member) => members(deck).includes(member))]));
  return { ...s, observation: { deals }, campaign: { ...s.campaign, observation: { ...record, tells, history } } };
}
