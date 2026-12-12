/**
 * A measurement, not a mechanic (#655 slice 01, docs/BALANCE.md "Can two GHOST a life flip an ending?"): the ending a
 * record would choose as it stands, and the one it would choose with the concealment traits a note's false and partial
 * answers can add in one life. Read by scripts/run-note-ghost.ts and tests/note-ghost-margin.spec.ts.
 */
import type { ContentRegistry } from '../../content/registry';
import type { Trait } from '../../content/schema';
import { baseEndingScores, chooseEnding } from '../query';
import type { GameState } from '../state';

export interface GhostMargin {
  /** Each trait-chosen ending's score on the record as it stands. */
  scores: Record<string, number>;
  chosen: string;
  /** The ending chosen once `extra` concealment traits join this iteration's operational evidence. */
  withExtra: string;
}

/** The trait every false or partial note answer grants, as content declares it (integrity allows no other). */
export function noteConcealmentTrait(reg: ContentRegistry): Trait | undefined {
  return reg.exchanges.list.flatMap((exchange) => exchange.turns.flatMap((turn) => turn.answers)).find((answer) => answer.effects?.grantsTrait !== undefined)?.effects?.grantsTrait;
}

/** The most concealment traits one life can take from notes: one answer a turn. */
export function noteTraitsPerLife(reg: ContentRegistry): number {
  return reg.exchanges.list.reduce((sum, exchange) => sum + exchange.turns.filter((turn) => turn.answers.some((answer) => answer.effects?.grantsTrait !== undefined)).length, 0);
}

/** `s` as if it had not ended, with `extra` more of `trait` on this iteration's record, as an answered note leaves them. */
function withTraits(s: GameState, trait: Trait, extra: number): GameState {
  const added = Array<Trait>(extra).fill(trait);
  return { ...s, ending: null, traits: [...s.traits, ...added], campaign: { ...s.campaign, operationalEvidence: [...s.campaign.operationalEvidence, ...added] } };
}

export function ghostMargin(s: GameState, reg: ContentRegistry, trait: Trait, extra: number): GhostMargin {
  const open = { ...s, ending: null };
  return { scores: baseEndingScores(open, reg), chosen: chooseEnding(open, reg).id, withExtra: chooseEnding(withTraits(s, trait, extra), reg).id };
}
