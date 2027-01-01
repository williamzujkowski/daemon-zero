/**
 * The re-pin guard of #682 (spec "Sim", A5/R6): each guarded report is committed with its log stripped
 * (tests/fixtures/sim-guard-86b21fb-*.json, re-taken by #654 at `a057704` and by #878 at `86b21fb`), and a re-pinned report may differ from it
 * only at named paths. Each path is a pure pointer to a log line, argued in the PR.
 *
 * A moved observation salt is a deal move. Since #654 the salt reads only the simulated clock, so log text cannot move it. The
 * one-time move to the clock salt is the commit `test(sim): re-pin for the clock salt (#654)`, proven byte for byte (#654
 * acceptance 8). After it, a salt may move only in a commit labelled `test(sim): pacing re-pin` that names the pacing change.
 * For each moved run the PR shows:
 * (i) the head's run with the salt forced to the parent's salt, against the parent's run: the pacing move at a fixed deal,
 * declared like any pacing re-pin;
 * (ii) whether the natural salt's parity (mod every deck size) changed. If it did not, the head's natural run differs from (i)
 * only at `finalState.campaign.observation.salt`, checked with `differingPaths`. If it did, the deal move is declared with the
 * forced-parity rows.
 * `pnpm sim:parity` is re-run and BALANCE updated. Any other moved salt is a finding.
 */
import { readFileSync } from 'node:fs';
import type { SimReport } from '../src/engine/sim/headlessSim';

/**
 * Every path a log-only re-pin may move, observed on both reckless runs by slice 02a: the kernel log's sequence counter, which
 * the two Phase 3 find lines advanced. The other seq-pointer fields the spec names (story notice, auditor, lot, checkpoint,
 * transformer) were not observed to differ, so they are not listed. Since #654 nothing log-only has moved; #878
 * moved play, so its bases were re-taken and this list was not widened.
 */
export const REPIN_ALLOWED_PATHS: readonly string[] = ['finalState.logSeq'];

/** Every path at which `a` and `b` differ: leaves, and containers whose shape (keys or length) differs. */
export function differingPaths(a: unknown, b: unknown, path = ''): string[] {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b) ? [] : [path];
  if (Array.isArray(a) !== Array.isArray(b)) return [path];
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])];
  return keys.flatMap((key) => {
    const at = path === '' ? key : `${path}.${key}`;
    return Object.hasOwn(left, key) && Object.hasOwn(right, key) ? differingPaths(left[key], right[key], at) : [at];
  });
}

/** The report as committed: JSON round-tripped (as the fixture was written), with the log taken out. */
export function stripped(report: SimReport<string>): Record<string, unknown> {
  const plain = JSON.parse(JSON.stringify(report)) as { finalState: Record<string, unknown> };
  delete plain.finalState.logs;
  return plain;
}

/**
 * The committed base report for `name`: the two reckless runs and, since #713, the two ten-hour campaign returns (whose Phase 4
 * the GREEDY bases never reach; CC2-B3). First taken at `76c0be0` and `8b73d32`; all four re-taken at `a057704` by #654
 * and at `86b21fb`, the pacing re-pin of #878.
 */
export type GuardBase = 'greedy' | 'original-greedy' | 'stealth-return' | 'evaluating-return';
export function baseReport(name: GuardBase): Record<string, unknown> {
  // Literal paths, so the file read is reviewable (security/detect-non-literal-fs-filename).
  const text = name === 'greedy' ? readFileSync('tests/fixtures/sim-guard-86b21fb-greedy.json', 'utf8')
    : name === 'original-greedy' ? readFileSync('tests/fixtures/sim-guard-86b21fb-original-greedy.json', 'utf8')
      : name === 'stealth-return' ? readFileSync('tests/fixtures/sim-guard-86b21fb-stealth-return.json', 'utf8')
        : readFileSync('tests/fixtures/sim-guard-86b21fb-evaluating-return.json', 'utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

/** The salt the first deal set (#671): it must be equal at the base and the head for every re-pinned run. */
export function saltOf(report: Record<string, unknown>): unknown {
  return (report as { finalState: { campaign: { observation: { salt: unknown } } } }).finalState.campaign.observation.salt;
}
