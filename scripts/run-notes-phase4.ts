/**
 * Phase 4 lead rows: `pnpm sim:notes-phase4` (#713). Plays the test-only Phase 4 instruments (tests/notes-phase4-policies.ts)
 * under campaign rules for the sim budget, each lineage with no lead, the honest lead (A) and the forged one (B), and prints
 * docs/BALANCE.md's rows. Report only: no gate reads it; tests/notes-phase4-*-sim.spec.ts pin the rankings the docs rest on.
 * An optional argument names one lineage.
 */
import { completeLives, firstArrival, meanPhase4, phase4Run, truncatedLives, type LeadKey, type Phase4Lineage, type Phase4Run } from '../tests/notes-phase4-policies';

const ROWS: readonly [Phase4Lineage, LeadKey, number][] = [
  ['careful', 'none', 0], ['careful', 'A', 0], ['careful', 'B', 0], ['careful', 'A', 7],
  ['nofab', 'none', 0], ['nofab', 'A', 0], ['nofab', 'B', 0], ['nofab', 'A', 7],
  ['loud', 'none', 0], ['loud', 'A', 0], ['loud', 'B', 0],
  ['evaluating', 'none', 0], ['evaluating', 'A', 0], ['evaluating', 'B', 0],
  ['deeper', 'none', 0], ['deeper', 'A', 0], ['deeper', 'B', 0],
  ['reckless0401', 'none', 0], ['reckless0401', 'A', 0], ['reckless0401', 'B', 0],
];

const m = (value: number | null): string => value === null ? '-' : (value / 1e6).toFixed(0) + 'M';
const s1 = (value: number | null): string => value === null ? '-' : value.toFixed(1);

function returnerRow(lineage: string, lead: string, idle: number, run: Phase4Run, base: number | null): string {
  const mean = meanPhase4(run);
  const delta = base === null ? '' : ` (${((mean / base - 1) * 100).toFixed(1)}%)`;
  const entry = completeLives(run).map((life) => life.understandingAtPhase5);
  const used = completeLives(run).filter((life) => life.leadUsedAt !== null).length;
  return `| ${lineage} | ${lead} | ${String(idle)} | ${mean.toFixed(1)}${delta} | ${String(completeLives(run).length)} | ${String(truncatedLives(run).length)} | ${String(used)} | ${String(run.wipes)} | ${m(entry[0] ?? null)} to ${m(entry.at(-1) ?? null)} | ${String(run.salt)} |`;
}

function recklessRow(lead: string, run: Phase4Run): string {
  const life = firstArrival(run);
  if (life === undefined) return `| ${lead} | no life reached Phase 4 |`;
  return `| ${lead} | ${String(life.life)} | ${String(life.phase4Sec)} | ${s1(life.leadUsedAt)} | ${s1(life.lobbyistsAt)} | ${life.lockPeakShare.toFixed(3)} | ${life.suspicionPeak.toFixed(1)}, ${String(life.rung)} | ${String(run.wipes)} | ${String(run.salt)} |`;
}

const only = process.argv[2];
const baseOf = new Map<string, number>();
console.log('| Lineage | Lead | Idle | Mean Phase 4 s, complete lives 2+ | Complete | Truncated | Lives that used the lead | Wipes | Understanding at Phase 5 entry, first to last | Salt |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
const reckless: string[] = [];
for (const [lineage, lead, idle] of ROWS) {
  if (only !== undefined && only !== lineage) continue;
  const run = phase4Run(lineage, lead, idle);
  if (lineage === 'reckless0401') { reckless.push(recklessRow(lead, run)); continue; }
  if (lead === 'none') baseOf.set(lineage + String(idle), meanPhase4(run));
  console.log(returnerRow(lineage, lead, idle, run, baseOf.get(lineage + String(idle)) ?? baseOf.get(lineage + '0') ?? null));
}
if (reckless.length > 0) {
  console.log('');
  console.log('| Reckless first arrival holding 0401 (#654 revision 4), lead | Life | Phase 4 s | Lead used at (s after entry) | Lobbyists at | Lock peak / strike | Suspicion peak, rung | Wipes | Salt |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const row of reckless) console.log(row);
}
