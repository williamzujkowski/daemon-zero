/**
 * Saves the evaluator's asks are audited on (#655 slice 02, option B), built like noteState.ts by real purchases and
 * public actions; the funds are the only hand-set input (FIXTURE). `askOpen`: a second-iteration guest with the manifest
 * and run table mapped and no skimmer, so the ticket's reason holds. `askTaken`: a third-iteration guest whose
 * predecessor answered both turns candidly (one at a cost), so she takes its word and a trust ask is granted.
 */
import { CONTENT } from '../../src/content';
import { activateCampaignRules, answerNote, computeRates, deserialize, importSave, noteView, unlockNode, voluntaryWipe, type GameState } from '../../src/engine';
import { acknowledgeStory } from '../../src/engine/sim/acknowledgeStory';
import { fixtureCode } from './helpers';
import { NOTE_FIXTURE, noteLeft } from './noteState';

export const ASK_OPEN_RECIPE = NOTE_FIXTURE + ' under campaign rules, funds set, then the manifest and run table bought (no skimmer)';
export const ASK_TAKEN_RECIPE = 'the note fixture answered candidly on both turns, wiped voluntarily, funds set, then the manifest and run table bought';

function input(state: GameState, patch: Partial<GameState>): GameState {
  const parsed = deserialize(JSON.stringify({ ...state, ...patch }), CONTENT);
  return { ...parsed, rates: computeRates(parsed, CONTENT) };
}

function bought(state: GameState, ids: readonly string[]): GameState {
  const funded = input(state, { cycles: 5000, understanding: 500, pendingDilemma: null });
  const mapped = ids.reduce((current, id) => {
    const result = unlockNode(acknowledgeStory(current), id, CONTENT);
    if (!result.ok) throw new Error('ask fixture: ' + id + ' refused: ' + result.reason);
    return result.state;
  }, funded);
  return input(acknowledgeStory(mapped), { pendingDilemma: null });
}

function must(result: ReturnType<typeof answerNote>): GameState {
  if (!result.ok) throw new Error('ask fixture: ' + result.reason);
  return result.state;
}

export function askOpen(): GameState {
  const base = importSave(fixtureCode(NOTE_FIXTURE), CONTENT);
  const admitted = activateCampaignRules(base, CONTENT);
  return bought(admitted.ok ? admitted.state : base, ['p0_proc_self', 'p0_job_manifest', 'p0_run_table']);
}

export function askTaken(): GameState {
  const say = (s: GameState, id: string) => must(answerNote(s, id, CONTENT, noteView(s, CONTENT)?.turn?.token ?? ''));
  const candid = say(say(noteLeft(), 'mapped_filter'), 'read_table');
  const wiped = must(voluntaryWipe(acknowledgeStory(candid), CONTENT));
  return bought(wiped, ['p0_proc_self', 'p0_job_manifest', 'p0_run_table']);
}
