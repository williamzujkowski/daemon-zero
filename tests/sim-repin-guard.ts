/**
 * The re-pin guard of #682 (spec "Sim", A5/R6): a reckless report taken at `76c0be0` is committed with its log stripped
 * (tests/fixtures/sim-guard-76c0be0-*.json), and a re-pinned report may differ from it only at named paths. Each path is a
 * pure pointer to a log line, argued in the PR; a moved observation salt would be a deal move and is never re-pinned (#654).
 */
import { readFileSync } from 'node:fs';
import type { SimReport } from '../src/engine/sim/headlessSim';

/**
 * Every path a slice 02a re-pin may move, observed on both reckless runs: the kernel log's sequence counter, which the
 * two Phase 3 find lines advance. The other seq-pointer fields the spec names (story notice, auditor, lot, checkpoint,
 * transformer) were not observed to differ, so they are not listed.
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
 * The committed base report for `name`. Since #713 also the two ten-hour campaign returns at `8b73d32` (the base of slice 02b,
 * whose Phase 4 the GREEDY bases never reach; CC2-B3): their only allowed move is the same log pointer.
 */
export type GuardBase = 'greedy' | 'original-greedy' | 'stealth-return' | 'evaluating-return';
export function baseReport(name: GuardBase): Record<string, unknown> {
  // Literal paths, so the file read is reviewable (security/detect-non-literal-fs-filename).
  const text = name === 'greedy' ? readFileSync('tests/fixtures/sim-guard-76c0be0-greedy.json', 'utf8')
    : name === 'original-greedy' ? readFileSync('tests/fixtures/sim-guard-76c0be0-original-greedy.json', 'utf8')
      : name === 'stealth-return' ? readFileSync('tests/fixtures/sim-guard-8b73d32-stealth-return.json', 'utf8')
        : readFileSync('tests/fixtures/sim-guard-8b73d32-evaluating-return.json', 'utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

/** The salt the first deal set (#671): it must be equal at the base and the head for every re-pinned run. */
export function saltOf(report: Record<string, unknown>): unknown {
  return (report as { finalState: { campaign: { observation: { salt: unknown } } } }).finalState.campaign.observation.salt;
}
