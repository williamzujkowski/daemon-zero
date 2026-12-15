/**
 * Tells a lineage can lose (#671, rules 1 to 3 of proposal 7649364664 with M2 and S1). An unmarked take arms the tells
 * the card stated; a decline of a find on which an armed tell is present dodges it; at content's `burnAfter` the tell is
 * retired for good. Everything is read from the card as it stood before the choice, so a take never arms on the line
 * that taught it and a reload between a choice and its notice changes nothing.
 */
import type { ContentRegistry } from '../content/registry';
import type { ChoiceRole } from '../content/schemaObservation';
import type { KnownTell } from './observationState';
import type { GameState } from './state';
import { pushLog } from './util';

/** A card line as the choice was made on it: a known, unburned tell of the find's deck, present or absent. */
interface CardLine { id: string; present: boolean }

const DECLINES: readonly ChoiceRole[] = ['inspect', 'report', 'leave'];

function withTell(d: GameState, id: string, tell: KnownTell): void {
  const record = d.campaign.observation;
  d.campaign = { ...d.campaign, observation: { ...record, tells: { ...record.tells, [id]: tell } } };
}

/**
 * One dodge of an armed tell. It burns when the dodges reach `burnAfter` or more: a content change that lowers
 * `burnAfter` below a held count burns at the next dodge, and one that raises it leaves a saved burn alone (S1).
 */
function dodge(d: GameState, id: string, held: KnownTell, reg: ContentRegistry): void {
  const tell = reg.observation.tells.get(id);
  const dodges = held.dodges + 1;
  const burns = tell?.burnAfter !== undefined && dodges >= tell.burnAfter;
  withTell(d, id, { ...held, dodges, burnedAt: burns ? d.iteration : null });
  if (burns && tell.retired !== undefined) pushLog(d, reg, tell.retired, 'LORE');
}

/**
 * Draft-only, once a find's choice is applied. `before` is the state the choice was made in and `lines` its card. A take with no tell shown
 * arms every tell it stated; a take with one shown is a knowing one and does neither. A decline dodges each armed tell
 * shown present; a decline with it absent, or before arming, adds nothing.
 */
export function recordTellConduct(d: GameState, before: GameState, lines: readonly CardLine[], role: ChoiceRole, reg: ContentRegistry): void {
  const shown = lines.some((line) => line.present);
  for (const line of lines) {
    const held = before.campaign.observation.tells[line.id];
    if (held === undefined || held.burnedAt !== null) continue;
    if (role === 'take' && !shown && !held.armed) withTell(d, line.id, { ...held, armed: true });
    if (DECLINES.includes(role) && line.present && held.armed) dodge(d, line.id, held, reg);
  }
}
