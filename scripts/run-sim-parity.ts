/**
 * Deal parity rows: `pnpm sim:parity` (#654). Plays GREEDY for the sim budget with the campaign's deal salt forced even
 * and forced odd, under legacy and campaign rules and in the original game, and prints the commit it ran at with each
 * run's final phase, wipes and Phase 3 time. Then #713's reckless first arrival holding 0401 (#654 revision 4, MM1-R4-A1),
 * with no lead, B and A, at its natural salt and at the opposite parity: whether its rankings hold at both. Then #705's 0409
 * decoder without the insuring nodes, lead on and off, at salt forced 0 and 1 (#729): it leaves Phase 3
 * only at odd parity, and the two should end alike at both. Last, #706's 0409-first lineage without weights escrow
 * (`answer0409` / `answer0409Off`) at the clock salt: whether a life still leaves Phase 3, so a lead spec pair that stops
 * witnessing an escape is seen here (#732). Report only: no gate and no spec reads it; docs/BALANCE.md records the rows.
 */
import { execFileSync } from 'node:child_process';
import { buildRegistry, CONTENT, ORIGINAL_RAW_CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { activateCampaignRules } from '../src/engine/campaign';
import { createInitialState, type GameState } from '../src/engine/state';
import { SIM_BUDGET_SEC } from '../src/engine/sim/gates';
import { runHeadlessSim, type SimReport } from '../src/engine/sim/headlessSim';
import { firstArrival, phase4Run, type LeadKey, type Phase4Run } from '../tests/notes-phase4-policies';
import { leftPhase3, peakPhase, type AnswerRun } from '../tests/phase3-answer-policies';
import { decoder0409NoEscrowAt, SIM_SCENARIOS } from '../tests/sim-worker-scenarios';

/**
 * The commit the rows were taken at, marked when tracked files differ from it (rows from an edited tree are not that commit's,
 * #729), or what the environment says when there is no repository (a tarball copy).
 */
function commit(): string {
  const git = (args: string[]): string => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    const head = git(['rev-parse', 'HEAD']);
    return git(['status', '--porcelain', '--untracked-files=no']) === '' ? head : `${head} + uncommitted changes`;
  } catch {
    return process.env.GITHUB_SHA ?? 'unknown (no git repository)';
  }
}

/** A new game under `rules`, admitted the way the app store admits it, with the salt set before the first deal. */
function start(reg: ContentRegistry, rules: 'legacy' | 'campaign', salt: number): GameState {
  let state = createInitialState(reg);
  if (rules === 'campaign') {
    const result = activateCampaignRules(state, reg);
    if (!result.ok) throw new Error(`campaign rules did not activate: ${result.reason}`);
    state = result.state;
  }
  return { ...state, campaign: { ...state.campaign, observation: { ...state.campaign.observation, salt } } };
}

function row(label: string, even: SimReport, odd: SimReport): string {
  const cell = (r: SimReport): string => {
    const phase3 = r.phaseReachedAtSec[3];
    return `${String(r.wipes)} wipes, Phase 3 at ${phase3 === undefined ? '-' : (phase3 / 60).toFixed(1) + ' min'}, ends Phase ${String(r.finalPhase)}`;
  };
  return `| ${label} | ${cell(even)} | ${cell(odd)} |`;
}

const RUNS: readonly [string, ContentRegistry, 'legacy' | 'campaign'][] = [
  ['Legacy', CONTENT, 'legacy'],
  ['Campaign', CONTENT, 'campaign'],
  ['Original, legacy', buildRegistry(ORIGINAL_RAW_CONTENT), 'legacy'],
];

/** The #713 rankings on one parity's three runs: B's lobbyists earlier and lock lower than no lead's, A's Phase 4 longer than B's. */
function rankings(runs: Record<LeadKey, Phase4Run>): string {
  const [none, forged, honest] = [firstArrival(runs.none), firstArrival(runs.B), firstArrival(runs.A)];
  if (none === undefined || forged === undefined || honest === undefined) return 'no life reached Phase 4: the rankings do not apply';
  const holds = (forged.lobbyistsAt ?? Infinity) < (none.lobbyistsAt ?? Infinity) && forged.lockPeakShare < none.lockPeakShare && honest.phase4Sec > forged.phase4Sec;
  const cell = (life: NonNullable<typeof none>): string => `${String(life.phase4Sec)} / ${life.lobbyistsAt?.toFixed(1) ?? '-'} / ${life.lockPeakShare.toFixed(3)}`;
  return `${cell(none)} | ${cell(forged)} | ${cell(honest)} | life ${String(none.life)}, ${String(runs.none.wipes)} wipes | ${holds ? 'all hold' : 'BROKEN'}`;
}

function reckless0401(salt?: number): Record<LeadKey, Phase4Run> {
  const runs = { none: phase4Run('reckless0401', 'none', 0, salt), B: phase4Run('reckless0401', 'B', 0, salt), A: phase4Run('reckless0401', 'A', 0, salt) };
  // A preset salt must survive campaign activation, or the forced row would silently be the natural one.
  if (salt !== undefined && Object.values(runs).some((run) => run.salt !== salt)) throw new Error(`forced salt ${String(salt)} did not hold`);
  return runs;
}

/** One `answer*` run at its clock salt: its totals and the lives that left Phase 3, or a loud note that none did. */
function escapeRow(name: string, run: AnswerRun): string {
  const left = leftPhase3(run).map((life) => `life ${String(life.life)} (${life.answers.map((a) => a.id).join(', ') || 'no answer'})`);
  const totals = `${String(run.salt)} | ${String(run.wipes)} wipes, peak ${String(peakPhase(run))}, ${run.ending ?? 'no ending'}`;
  return `| ${name} | ${totals} | ${left.length > 0 ? `yes: ${left.join(', ')}` : 'NO: no life leaves Phase 3'} |`;
}

const started = performance.now();
console.log(`GREEDY, ${String(SIM_BUDGET_SEC / 3600)} h, deal salt forced, at ${commit()}\n`);
console.log('| Run | Even (salt 0) | Odd (salt 1) |');
console.log('|---|---|---|');
for (const [label, reg, rules] of RUNS) {
  const [even, odd] = [0, 1].map((salt) => runHeadlessSim(reg, { strategy: 'GREEDY', maxSimSec: SIM_BUDGET_SEC, initialState: start(reg, rules, salt) }));
  if (even === undefined || odd === undefined) throw new Error('both parities must run');
  console.log(row(label, even, odd));
}
const natural = reckless0401();
const salt = natural.none.salt ?? 0;
console.log('\n#713 reckless first arrival holding 0401, no escrow (Phase 4 s / lobbyists s / lock peak share):\n');
console.log('| Salt | No lead | B (0411) | A (0405) | First arrival | Rankings |');
console.log('|---|---|---|---|---|---|');
console.log(`| natural ${String(salt)} (${salt % 2 === 0 ? 'even' : 'odd'}) | ${rankings(natural)} |`);
const opposite = (salt + 1) % 2;
console.log(`| forced ${String(opposite)} (${opposite === 0 ? 'even' : 'odd'}) | ${rankings(reckless0401(opposite))} |`);
console.log('\n#705 0409-first decoder without the insuring nodes (`withoutInsurance`), lead on / effect removed:\n');
console.log('| Salt | Lead on | Effect removed | Same peak and ending |');
console.log('|---|---|---|---|');
for (const forced of [0, 1]) {
  const [on, off] = [false, true].map((removed) => decoder0409NoEscrowAt(forced, removed));
  if (on === undefined || off === undefined || on.salt !== forced || off.salt !== forced) throw new Error(`forced salt ${String(forced)} did not hold`);
  const peak = (run: typeof on): number => Math.max(...run.lives.map((life) => life.peakPhase));
  const cell = (run: typeof on): string => `${String(run.wipes)} wipes, peak ${String(peak(run))}, ${run.ending ?? 'no ending'}`;
  console.log(`| ${String(forced)} (${forced % 2 === 0 ? 'even' : 'odd'}) | ${cell(on)} | ${cell(off)} | ${peak(on) === peak(off) && on.ending === off.ending ? 'yes' : 'NO'} |`);
}
console.log('\n#706 0409-first decoder without weights escrow (`withoutEscrow`), clock salt: does a life still leave Phase 3?\n');
console.log('| Run | Salt | Totals | Leaves Phase 3 |');
console.log('|---|---|---|---|');
const answers = [['answer0409', SIM_SCENARIOS.answer0409()], ['answer0409Off', SIM_SCENARIOS.answer0409Off()]] as const;
for (const [name, run] of answers) console.log(escapeRow(name, run));
if (answers.some(([, run]) => leftPhase3(run).length === 0)) {
  console.log('\nThe lead spec\'s 0409 pair no longer witnesses an escape: T1/T2 in tests/phase3-answer-lead-sim.spec.ts will fail; follow the re-pin or design rule in docs/BALANCE.md, "A Phase 3 answer without escrow" (#732).');
}
console.log(`\nsimulated in ${((performance.now() - started) / 1000).toFixed(1)} s of wall time (report only, not a gate)`);
