/**
 * What the voluntary wipe's confirmation says of a pinned clue (#722): kept or lost, from the engine's
 * previewWipe(...).aboveResidual, the value the wipe itself hands to the clue, so the line never recomputes the rule.
 * Nothing when no clue is pinned.
 */
export function clueConfirmText(pinned: boolean, aboveResidual: boolean): string | null {
  if (!pinned) return null;
  // The lost reason matches the note card's (PredecessorNotes): the same carriers keep both.
  return aboveResidual ? 'Pinned clue: kept.' : 'Pinned clue: lost; no retention tier, no running escrow.';
}
