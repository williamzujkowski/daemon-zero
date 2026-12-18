/**
 * CLI for the append-only ledger check (#820): `ci` in the Actions checkout (the step's working directory), `local`
 * from `make release-ledger` (this repository). Takes only the mode; root and anchor are never read from argv or env.
 */
import { resolve } from 'node:path';
import { checkLedgerRepo } from './release-ledger-repo';

const mode = process.argv[2];
if (process.argv.length !== 3 || (mode !== 'ci' && mode !== 'local')) {
  console.error('usage: tsx scripts/verify-release-ledger.ts ci|local');
  process.exitCode = 1;
} else {
  const root = mode === 'ci' ? process.cwd() : resolve(__dirname, '..');
  const report = checkLedgerRepo({ mode, root, env: process.env });
  console.log(report.lines.join('\n'));
  process.exitCode = report.verdict === 'fail' ? 1 : 0;
}
