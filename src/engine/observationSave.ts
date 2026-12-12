/**
 * Load-time rules for observed play (#659). Two rules that never overlap: a structurally wrong record (an entry out of
 * order, past the bounds, or from an iteration that has not happened) is refused; a well-formed record naming a tell,
 * deck or find content no longer has is reconciled by dropping that id. A recorded outcome that teaches a tell is true
 * history, so a save written before v40 learns that tell here; nothing else is reconstructed.
 */
import type { ContentRegistry } from '../content/registry';
import type { RawSave } from './save';
import { newKnownTell, type LedgerEntry } from './observationState';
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
 * v43 (#671): no earlier build burned a tell or recorded whether a report met a test. Each known tell gains a null
 * `burnedAt`, each ledger entry and each finished run's find counts a null `reportedPlanted` (never reconstructed). The
 * `armed`, `dodges` and `salt` a v42 build held at rest are kept as they are: nothing wrote them, so a migrated lineage
 * starts unarmed. Literals only, and only its own fields, so the step can be renumbered past another unchanged.
 */
export function migrateTells(save: RawSave): RawSave {
  const campaign = isRecord(save.campaign) ? save.campaign : {};
  const legacy = isRecord(save.legacy) ? save.legacy : {};
  const record = isRecord(campaign.observation) ? campaign.observation : {};
  const tells = isRecord(record.tells)
    ? Object.fromEntries(Object.entries(record.tells).map(([id, tell]) => [id, isRecord(tell) ? { ...tell, burnedAt: null } : tell]))
    : record.tells;
  const ledger = Array.isArray(record.ledger) ? record.ledger.map((entry: unknown) => isRecord(entry) ? { ...entry, reportedPlanted: null } : entry) : record.ledger;
  const runs = Array.isArray(legacy.runs)
    ? legacy.runs.map((run: unknown) => isRecord(run) && isRecord(run.finds) ? { ...run, finds: { ...run.finds, reportedPlanted: null } } : run)
    : legacy.runs;
  return { ...save, legacy: { ...legacy, runs }, campaign: { ...campaign, observation: { ...record, tells, ledger } } };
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

/**
 * v43 shapes play could not have written (#671). None reads content: a change to `burnAfter` must never refuse a played
 * save, so a burn is held to the clock and to arming, and a count of reports that met a test to the reports made.
 */
function tellsProblem(s: GameState): string | null {
  const tells = Object.values(s.campaign.observation.tells);
  if (tells.some((tell) => tell.burnedAt !== null && tell.burnedAt > s.iteration)) return 'save records a tell burned in an iteration that has not happened';
  if (tells.some((tell) => tell.burnedAt !== null && !tell.armed)) return 'save records a tell burned without being armed';
  // A burn needs dodges reaching burnAfter, which integrity holds at 1 or more, and dodges never fall.
  if (tells.some((tell) => tell.burnedAt !== null && tell.dodges === 0)) return 'save records a tell burned without a dodge';
  const reports = (entry: LedgerEntry): number => entry.shown.report + entry.notShown.report + entry.none.report;
  const over = s.campaign.observation.ledger.some((entry) => (entry.reportedPlanted ?? 0) > reports(entry))
    || s.legacy.runs.some((run) => run.finds !== null && (run.finds.reportedPlanted ?? 0) > run.finds.report);
  return over ? 'save records more reports met a test than were made' : null;
}

/** Why the save must be refused, or null. The schema already holds order and bounds; this holds them to the clock and to content. */
export function observationProblem(s: GameState, reg: ContentRegistry): string | null {
  const record = s.campaign.observation;
  const future = (entries: readonly { iteration: number }[]): boolean => entries.some((entry) => entry.iteration > s.iteration);
  if (Object.values(record.history).some(future)) return 'save records a take in an iteration that has not happened';
  if (future(record.ledger)) return 'save records finds in an iteration that has not happened';
  return tellsProblem(s) ?? dealProblem(s, reg);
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
  for (const id of taughtByRecord(s, reg)) tells[id] ??= newKnownTell();
  const history = Object.fromEntries(Object.entries(record.history).filter(([deck]) => reg.observation.decks.has(deck))
    .map(([deck, takes]) => [deck, takes.filter((take) => members(deck).includes(take.member))]));
  const deals = Object.fromEntries(Object.entries(s.observation.deals).filter(([deck]) => reg.observation.decks.has(deck))
    .map(([deck, planted]) => [deck, planted.filter((member) => members(deck).includes(member))]));
  return { ...s, observation: { deals }, campaign: { ...s.campaign, observation: { ...record, tells, history } } };
}
