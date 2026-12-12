/**
 * Note-answer ending margins: `pnpm sim:note-ghost` (#661). Prints the rows of docs/BALANCE.md's "Can two GHOST a life
 * flip an ending?" table: every sim policy played under campaign rules for the sim budget, the ending its final record
 * would choose, and the one it would choose with a life's worth of note concealment added. Report only: it exits 0
 * unless a run throws; tests/note-ghost-margin.spec.ts pins the rows the docs rest on.
 */
import { CONTENT } from '../src/content';
import { activateCampaignRules } from '../src/engine/campaign';
import type { GameState } from '../src/engine/state';
import type { ContentRegistry } from '../src/content/registry';
import { SIM_BUDGET_SEC } from '../src/engine/sim/gates';
import { ghostMargin, noteConcealmentTrait, noteTraitsPerLife } from '../src/engine/sim/ghostMargin';
import { runPolicySim } from '../src/engine/sim/headlessSim';
import { SIM_POLICIES } from '../src/engine/sim/policies';

const trait = noteConcealmentTrait(CONTENT);
const extra = noteTraitsPerLife(CONTENT);
if (trait === undefined) throw new Error('content declares no concealing note answer');
console.log(`| Policy | Reached | Scores | Chosen | With ${String(extra)} more ${trait} |`);
console.log('|---|---|---|---|---|');
for (const policy of SIM_POLICIES.values()) {
  const enter = (s: GameState, reg: ContentRegistry): GameState => { const result = activateCampaignRules(s, reg); return result.ok ? result.state : s; };
  const run = runPolicySim(CONTENT, { ...policy, step: (s, reg) => policy.step(enter(s, reg), reg) }, { maxSimSec: SIM_BUDGET_SEC });
  const margin = ghostMargin(run.finalState, CONTENT, trait, extra);
  const scores = Object.entries(margin.scores).map(([id, score]) => `${id} ${String(score)}`).join(', ');
  console.log(`| ${policy.id} | ${run.finalState.ending ?? 'no ending'} | ${scores} | ${margin.chosen} | ${margin.withExtra === margin.chosen ? 'unchanged' : '**' + margin.withExtra + '**'} |`);
}
