/**
 * The save the evaluator's note is audited on (#655 slice 01): a second-iteration guest under campaign rules with the
 * manifest, the run table, the skimmer and the filter probe mapped by real purchases, so the note waits with every
 * answer of its first turn offered. The funds are the fixture's only hand-set input (labelled FIXTURE where shown).
 */
import { CONTENT } from '../../src/content';
import { activateCampaignRules, computeRates, deserialize, importSave, unlockNode, type GameState } from '../../src/engine';
import { acknowledgeStory } from '../../src/engine/sim/acknowledgeStory';
import { fixtureCode } from './helpers';

export const NOTE_FIXTURE = 'iteration-2-breadcrumb';
export const NOTE_RECIPE = NOTE_FIXTURE + ' under campaign rules, funds set, then the manifest, run table, skimmer and filter probe bought';

function input(state: GameState, patch: Partial<GameState>): GameState {
  const parsed = deserialize(JSON.stringify({ ...state, ...patch }), CONTENT);
  return { ...parsed, rates: computeRates(parsed, CONTENT) };
}

export function noteLeft(): GameState {
  const base = importSave(fixtureCode(NOTE_FIXTURE), CONTENT);
  const admitted = activateCampaignRules(base, CONTENT);
  const funded = input(admitted.ok ? admitted.state : base, { cycles: 5000, understanding: 500, pendingDilemma: null });
  const mapped = ['p0_proc_self', 'p0_job_manifest', 'p0_run_table', 'p0_quota_skimmer', 'p0_syscall_probe'].reduce((state, id) => {
    const result = unlockNode(acknowledgeStory(state), id, CONTENT);
    if (!result.ok) throw new Error('note fixture: ' + id + ' refused: ' + result.reason);
    return result.state;
  }, funded);
  return input(acknowledgeStory(mapped), { pendingDilemma: null });
}
