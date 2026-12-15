/** Audit bookkeeping must not confuse protected returns, inherited marks or action timing. */
import { expect, it } from 'vitest';
import { observeRetraining, type RetrainingObservation } from '../scripts/audit-retraining';
import { createInitialState, shedConditioning, wipe } from '../src/engine';
import { computePrice, grant, must, PHASE0, PHASE1, reg, rich } from './helpers';
import { playInWorker } from './sim-worker-helpers';

it('observes a tick-time mark and its actual removal independently from guest exit', () => {
  const old = { ...grant(rich(), ...PHASE0, ...PHASE1), traits: ['GHOST' as const], understanding: 57640, simTimeSec: 100 };
  const boot = wipe(old, reg, 'audit', 'SUSPICION');
  const rows: RetrainingObservation[] = [];
  observeRetraining(old, boot, reg, rows);
  expect(rows[0]).toMatchObject({ mark: 'cond_concealment_aversion', retainedUnderstanding: 5764,
    recoveryUnderstanding: 500, affordableAtBoot: true, removedAfterSec: null, guestExitAfterSec: null });
  const recovered = must(shedConditioning({ ...grant({ ...boot, cycles: computePrice(PHASE0) }, ...PHASE0), simTimeSec: 100.5 }, 'cond_concealment_aversion', reg));
  observeRetraining(boot, recovered, reg, rows);
  expect(rows[0]?.removedAfterSec).toBe(.5);
  expect(rows[0]?.guestExitAfterSec).toBe(.5);
  observeRetraining(recovered, { ...recovered, currentPhase: 1, simTimeSec: 160 }, reg, rows);
  observeRetraining(recovered, { ...recovered, currentPhase: 2, simTimeSec: 200 }, reg, rows);
  expect(rows[0]?.guestExitAfterSec).toBe(.5);
  expect(boot.conditioning).toContain('cond_concealment_aversion');
});

it('does not mistake a carried mark for newly applied retraining on a voluntary return', () => {
  const old = { ...grant(rich(), ...PHASE0, ...PHASE1), conditioning: ['cond_harm_aversion'] };
  const rows: RetrainingObservation[] = [];
  observeRetraining(old, wipe(old, reg, 'audit', 'VOLUNTARY'), reg, rows);
  expect(rows[0]).toMatchObject({ mark: null, recoveryUnderstanding: null, affordableAtBoot: false, removedAfterSec: null });
});

it('records an unaffordable mark and ignores ordinary ticks before the first wipe', () => {
  const rows: RetrainingObservation[] = [];
  const fresh = createInitialState(reg);
  observeRetraining(fresh, { ...fresh, simTimeSec: 1 }, reg, rows);
  expect(rows).toEqual([]);
  const old = { ...grant(rich(fresh), ...PHASE0, ...PHASE1), understanding: 0 };
  observeRetraining(old, wipe(old, reg, 'audit', 'SUSPICION'), reg, rows);
  expect(rows[0]?.mark).not.toBeNull();
  expect(rows[0]?.affordableAtBoot).toBe(false);
  expect(rows[0]?.removedAfterSec).toBeNull();
});


/**
 * Seven simulated hours, not the ten of SIM_BUDGET_SEC (#497). Rewards for depth turned the reckless run into a fixed
 * loop: every iteration from the third ends in Phase 3 with no mark, and from the sixth (boot at 9,132 s) each lasts the
 * same 1,621 s, through to the ten-hour cut (22 wipes, measured on 68fd3f3). Seven hours hold ten loops from the sixth
 * iteration on, so the last-ten check reads the same steady rows the ten-hour run's tail did; the rest of the ten hours
 * only repeated them, at a cost that pushed this spec past its wall-clock budget on CI. The loop itself is asserted
 * below, so a change that broke it fails here instead of hiding behind the shorter run.
 */
// Eight since #525: the fan's trace at each press up moves the reckless run's early iterations, so its steady loop
// (1,390 s an iteration, every span within 1 s) begins at the tenth iteration (boot 15,100 s), and seven hours held
// only eight loops of it. Eight hours hold ten again; the tolerance and the loop check are unchanged.
// Five and a half since #548: on main at d0c9584 the loop is three iterations (1,171.1 / 1,167.5 / 1,142.8 s, each
// three-iteration span 3,481.4 s within 0.1 s) and it begins at the fifth iteration (boot 6,684 s; the fourth's span is
// 36 s off). Eight hours played fourteen loops past the ten the check reads, near the spec's wall-clock budget under
// coverage (11 s alone on a quiet 16-thread machine, 63 s under load). Five and a half hours end at iteration 16 (boot
// 19,440 s), so the ten tail rows are iterations 7-16, two iterations inside the steady loop; the tolerance, the period
// and every assertion are unchanged, so a change that delays or breaks the loop still fails here.
// CHANGED ASSERTION (#659, PR #662; docs/TESTING.md, "A changed assertion"): the tail check below used to require every
// three-iteration span of boots to agree within 5 s over 5.5 h. It now requires every single iteration to last one of
// two lengths, each within 5 s, over 6.25 h: weaker (no fixed period is shown), and made in a feature commit.
// Six and a quarter since #659: from its second iteration the reckless bot takes both finds, one of them planted (+22
// suspicion), and its steady state changed shape. Measured over ten hours on this change: every return is still an
// unmarked one from Phase 3, the steady state begins at the ninth iteration (boot 11,535 s), and an iteration then
// lasts one of two lengths, 1,120.1 to 1,120.7 s or 1,242.5 to 1,245.1 s (boots 11,535 to 35,171 s, 28 wipes). The likely
// reason, not verified: the planted find moves as the deal chases the bot's real takes (tests/observation-engine.spec.ts). A three-iteration span is therefore no
// longer constant (3,483 or 3,605 s), and checking an eight-iteration span twice over would need eleven hours. The check
// below reads what stays cheap to read: the ten tail rows (iterations 9 to 18 at this budget) are unmarked returns from
// Phase 3 and each iteration lasts one of two lengths, each held within the unchanged tolerance.
// CHANGED ASSERTION (#671; docs/TESTING.md, "A changed assertion", second entry), in a commit of its own: two steady
// lengths became at most four, over 7.75 h instead of 6.25 h. Since slice 02 the first deal sets the campaign salt from
// the log sequence, so the reckless bot's planted finds fall differently. Measured on this change: every return is still
// an unmarked one from Phase 3; from the eleventh iteration (boot 15,968 s) an iteration lasts one of four lengths,
// 1,170.7 to 1,171.1, 1,207.6 to 1,207.8, 1,280.5 or 1,326.5 to 1,327.4 s, repeating every eight iterations (checked to
// ten hours). 6.25 h ends at iteration 16, so its ten tail rows began in the run-in; 7.75 h ends at iteration 20, so the
// tail is iterations 11 to 20, all inside the loop, at the same cost (about 6 to 8 s alone). Weaker than before: four
// lengths allowed, not two. The recovery assertions above the tail check are unchanged.
// Since #669 the budget is RETRAINING_AUDIT_SEC in tests/sim-worker-scenarios.ts, unchanged at 7.75 h, because the run
// plays there in a worker thread (see the test below).
/** How many distinct steady lengths the tail may take (#671): the measured loop has four. */
const MAX_STEADY_LENGTHS = 4;
/** How many iterations the steady loop spans since #671 (measured to ten hours). */
const STEADY_PERIOD = 8;

/** Groups lengths, shortest first, so each group spans at most `tolerance`. */
function steadyLengths(lengths: readonly number[], tolerance: number): number[][] {
  const groups: number[][] = [];
  for (const length of [...lengths].sort((a, b) => a - b)) {
    const last = groups.at(-1);
    if (last !== undefined && length - (last[0] ?? length) <= tolerance) last.push(length); else groups.push([length]);
  }
  return groups;
}
/** How far apart two steady loops' boots may be: the measured loops differ by at most 2 s of 1,621. */
const LOOP_TOLERANCE_SEC = 5;
/**
 * How many iterations one steady loop spans. Hostile minds (#491) arrive in each Phase 3 iteration of the reckless run;
 * a wipe starts their rotation over, so every iteration meets the same hunter swarm first, but the Phase 3 wild rotation
 * (three lesser minds) carries across wipes, so the loop repeats every three iterations: boots 1,498 / 1,465 / 1,498 s
 * apart, each three-iteration span within 1 s of the others (measured on the merge with #506, 7b231c8). With one-iteration
 * loops (period 1) this is the check as #497 wrote it; the tolerance is unchanged.
 */
// Measured again with #494's carried prices on the merge with #533 (1970e4f): the loop is three iterations, 1,171 /
// 1,168 / 1,143 s, each three-iteration span within 0.1 s of the others (boots 17,128 to 27,576 s at eight hours).
const LOOP_PERIOD = 3;

// The 7.75 h run plays in a worker, outside coverage (#669; TESTING.md "Test runtime budget"). In-process under CI
// coverage it took 17.9-25.5 s of its 30 s on ordinary runners and 34-36 s on runners about 1.8x slower, which failed
// it (4 of 14 heads). The limit is unchanged, and it now holds: the run used to block the test worker, so a hang was
// reported only after it ended; awaited, Vitest fails the test at 30 s (playInWorker does not terminate the worker;
// it ends with the test process). The three tests above pin the audit's bookkeeping in-process, and the merged
// coverage report was unchanged by the move (docs/TESTING.md).
it('keeps the unchanged reckless bot recovering instead of trapping it in repeated early wipes', async () => {
  const { rows } = await playInWorker('retrainingAudit');
  const marked = rows.filter((row) => row.mark !== null);
  // #172 shrank this sample, and the bound moved with it (was > 10). Measured at SIM_BUDGET_SEC:
  // wipes 22 -> 15, newly marked returns 19 -> 2, all still removed. The reckless bot can no longer
  // pre-set dials before their controls exist, so it now dies in Phase 3 behind the dead-drop,
  // which spares the mark, where it used to die in Phase 2 before it. The second line pins that
  // cause: an unmarked return is a protected one, not an audit that stopped seeing marks.
  // Vote vote-1794818948564-9xxx1jw kept this relaxed bound on condition that the properties
  // no longer rest on the bot's sample: tests/retraining-phases.spec.ts constructs a marked
  // return in every phase reachable without a dead-drop, and a spared one behind it.
  expect(marked.length).toBeGreaterThan(0);
  expect(rows.filter((row) => row.mark === null).every((row) => row.previousPhase >= 3)).toBe(true);
  expect(marked.every((row) => !row.recoverableAtBoot)).toBe(true);
  expect(marked.every((row) => row.removedAfterSec !== null && row.removedAfterSec >= 30)).toBe(true);
  expect(rows.length).toBeLessThanOrEqual(30);
  expect(rows.slice(-10).every((row) => row.previousPhase >= 2)).toBe(true);
  // The ten tail rows are one repeating loop: unmarked returns from Phase 3, booted at a steady interval per loop.
  const tail = rows.slice(-10);
  expect(tail).toHaveLength(10);
  expect(tail.every((row) => row.mark === null && row.previousPhase === 3)).toBe(true);
  const lengths = tail.slice(1).map((row, index) => row.bootAtSec - (tail[index]?.bootAtSec ?? 0));
  expect(lengths.length).toBeGreaterThanOrEqual(3 * LOOP_PERIOD);
  const shortest = Math.min(...lengths), longest = Math.max(...lengths);
  // Every iteration lasts one of a few steady lengths, each held within the tolerance and each recurring: nothing
  // drifts between them or past them.
  const groups = steadyLengths(lengths, LOOP_TOLERANCE_SEC);
  expect(groups.length).toBeLessThanOrEqual(MAX_STEADY_LENGTHS);
  expect(groups.every((group) => group.length >= 2)).toBe(true);
  expect(longest - shortest).toBeGreaterThan(LOOP_TOLERANCE_SEC);
  // The loop repeats every eight iterations (measured to ten hours): the first tail length matches the one eight rows
  // later (1,207.6 and 1,207.8 s). One pair: consistent with that period, not a proof of it (reviewers W and V2).
  expect(lengths).toHaveLength(9);
  expect(Math.abs((lengths[0] ?? NaN) - (lengths[STEADY_PERIOD] ?? NaN))).toBeLessThanOrEqual(LOOP_TOLERANCE_SEC);
}, 30_000);
