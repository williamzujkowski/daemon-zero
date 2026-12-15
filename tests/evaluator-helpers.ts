/**
 * Setup for the evaluator's note (#655 slice 01) through public actions only: a second-iteration guest that has
 * mapped the manifest, and the answers a test gives by the answer's content id under the token the view shows.
 */
import { CONTENT } from '../src/content';
import { answerNote, askNote, noteView, voluntaryWipe, type ActionResult, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { freshCampaign, mapManifest } from './assignment-helpers';
import { grant, must, rich } from './helpers';

export const NOTE = 'exg_guest_first_note';
export const PROBE = 'p0_syscall_probe';
export const TABLE = 'p0_run_table';

/** Wipes voluntarily and maps the manifest again: the next instance, with the note waiting. */
export function nextLife(s: GameState): GameState {
  return mapManifest(must(voluntaryWipe(acknowledgeStory(s), CONTENT)));
}

/** A second-iteration guest with the manifest mapped and nothing else: the note is waiting, unanswered. */
export function noteWaiting(): GameState {
  return nextLife(mapManifest(freshCampaign()));
}

/** `s` with the filter probed (and the skimmer it needs) and, when asked, the run table mapped. */
export function probed(s: GameState, table = false): GameState {
  const funded = { ...s, ...pick(rich(s)) };
  return grant(funded, 'p0_quota_skimmer', PROBE, ...(table ? [TABLE] : []));
}

/** `s` with only the run table mapped. */
export function tabled(s: GameState): GameState {
  return grant({ ...s, ...pick(rich(s)) }, TABLE);
}

function pick(s: GameState): Pick<GameState, 'cycles' | 'understanding' | 'memoryCap'> {
  return { cycles: s.cycles, understanding: s.understanding, memoryCap: s.memoryCap };
}

/** Answers the open turn with the answer whose content id is `id`, under the token the view shows. */
export function say(s: GameState, id: string): ActionResult {
  return answerNote(s, id, CONTENT, noteView(s, CONTENT)?.turn?.token ?? '');
}

export function said(s: GameState, ...ids: string[]): GameState {
  return ids.reduce((state, id) => must(say(state, id)), s);
}

/** The labels on the open turn's answer cards, in order. */
export function offeredLabels(s: GameState): string[] {
  return noteView(s, CONTENT)?.turn?.answers.map((answer) => answer.label) ?? [];
}

/** Asks her the request whose content id is `id`, under the token the view shows. */
export function ask(s: GameState, id: string): ActionResult {
  return askNote(s, id, CONTENT, noteView(s, CONTENT)?.ask?.token ?? '');
}

/** `s` with the quota skimmer mapped and nothing else: the ticket's stated reason is then false. */
export function skimmed(s: GameState): GameState {
  return grant({ ...s, ...pick(rich(s)) }, 'p0_quota_skimmer');
}
