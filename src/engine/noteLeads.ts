/**
 * Leads (#682, slice 02a of #666): what a held predecessor note opens. A leaf module with no engine imports, so the epistemic
 * gates, the discoverability query and the purchase visibility rule can all read it without a require cycle.
 */
import type { Requirements } from '../content/schema';
import type { GameState } from './state';

/** Whether this life holds the note: decoded, and kept by every wipe since (#677). Released and lost records do not hold. */
export function holdsNote(s: GameState, noteId: string): boolean {
  return s.campaign.predecessorNotes.some((entry) => entry.id === noteId && entry.held);
}

/**
 * Whether a lead is hidden, not locked (spec decision 2, A1): its requirements name a note this life does not hold. The one
 * query `isNodeDiscoverable`, `actionShown` and the reading observer read. Callers never apply it to an owned node: a bought
 * lead is listed as owned even when the note is no longer held.
 */
export function heldNoteHides(s: GameState, req: Requirements | undefined): boolean {
  return req?.heldNote !== undefined && !holdsNote(s, req.heldNote);
}
