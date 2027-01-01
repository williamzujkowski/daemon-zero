/**
 * T2 and T3 of #820 (spec revision 2 §5 as amended by revisions 3 and 4): `checkLedgerRepo` against mkdtemp git
 * repositories built with commit-tree, a few CLI subprocess cases, and the structure pins on ci.yml, the Makefile and
 * the anchor. Every git call and child gets an explicit scrubbed environment; the real repository must not change.
 */
/* eslint-disable security/detect-non-literal-fs-filename -- Fixture paths under mkdtemp and the repository's own files. */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CORRECTIONS_FILE, LEDGER_FILE } from '../scripts/release-ledger-append';
import { LEDGER_ANCHOR, checkLedgerRepo, type LedgerMode } from '../scripts/release-ledger-repo';
import { baseLedger, burned, replace, seed1Fixed, text, withEntry, without } from './release-ledger-fixtures';
import {
  Repo, anchored, clone, git, ledgerFile, prEnv, pullRequest, pushEnv, removeTempDirs, scrubbedEnv, servedSource as source, symlink, tempDir, type Env, type Files,
} from './release-ledger-git';

const REAL_ROOT = resolve(__dirname, '..');
const real = (args: string[]) => spawnSync('git', args, { cwd: REAL_ROOT, env: scrubbedEnv() as NodeJS.ProcessEnv, encoding: 'utf8' });
const REAL_IS_REPO = real(['rev-parse', '--is-inside-work-tree']).status === 0;
/** What the fixture code could write, read from the real root: HEAD, its ref, the refs fixtures name, index, config. */
const realState = () => [
  real(['rev-parse', 'HEAD']).stdout, real(['symbolic-ref', '-q', 'HEAD']).stdout,
  // refs/replace/<LEDGER_ANCHOR> too: the CLI case writes it, and in the real repo it would redirect every local check.
  ...['refs/heads/main', 'refs/remotes/origin/main', `refs/replace/${LEDGER_ANCHOR}`].map((ref) => real(['rev-parse', '-q', '--verify', ref]).stdout),
  real(['ls-files', '-s']).stdout, readFileSync(resolve(REAL_ROOT, real(['rev-parse', '--git-path', 'config']).stdout.trim())),
];
const BEFORE = REAL_IS_REPO ? realState() : [];

afterAll(removeTempDirs);

// The checker's own environment has no GIT_NO_LAZY_FETCH: the checker must set it itself (mutation 18).
const checkerEnv = (env: Env) => scrubbedEnv({ GIT_NO_LAZY_FETCH: undefined, ...env });
const run = (repo: Repo | string, mode: LedgerMode, env: Env, anchor: string) =>
  checkLedgerRepo({ mode, root: typeof repo === 'string' ? repo : repo.root, env: checkerEnv(env), anchor });
const verdict = (...args: Parameters<typeof run>) => {
  const report = run(...args);
  return { verdict: report.verdict, rules: report.rules };
};
const pass = { verdict: 'pass', rules: [] };
const fail = (...rules: string[]) => ({ verdict: 'fail', rules });
const skip = { verdict: 'skip', rules: [] };
const corrections = (records: unknown[]): Files => ({ [CORRECTIONS_FILE]: text(records) });

describe('ci, pull_request', () => {
  it('passes a pure append in the merge commit and prints P, the anchor, the versions and the verdict', () => {
    // As on main: the anchor has no corrections file, and the PR's head has one.
    const { repo, anchor } = anchored(true);
    const { head, merge } = pullRequest(repo, anchor, { ...ledgerFile([...baseLedger(), burned(6, 46)]), ...corrections([]) });
    const report = run(repo, 'ci', prEnv(anchor, head, merge), anchor);
    expect(report.verdict).toBe('pass');
    expect(report.lines[0]).toBe(`release ledger (ci, pull_request): P = ${anchor}, anchor = ${anchor}`);
    expect(report.lines).toContain(`version ${anchor}: checked`);
    expect(report.lines.at(-1)).toBe('verdict: pass');
  });

  it('A2: N1a in the merge commit', () => {
    const { repo, anchor } = anchored();
    const { head, merge } = pullRequest(repo, anchor, ledgerFile(without(5)));
    expect(verdict(repo, 'ci', prEnv(anchor, head, merge), anchor)).toEqual(fail('A2'));
  });

  it('A6: parents not [base, head], HEAD not GITHUB_SHA, an unknown event, a missing variable', () => {
    const { repo, anchor } = anchored();
    const { head, merge } = pullRequest(repo, anchor, { 'x.txt': 'x\n' });
    expect(verdict(repo, 'ci', prEnv(anchor, anchor, merge), anchor)).toEqual(fail('A6'));
    expect(verdict(repo, 'ci', { ...prEnv(anchor, head, merge), GITHUB_SHA: head }, anchor)).toEqual(fail('A6'));
    expect(verdict(repo, 'ci', { ...prEnv(anchor, head, merge), LEDGER_EVENT: 'workflow_dispatch' }, anchor)).toEqual(fail('A6'));
    expect(verdict(repo, 'ci', { ...prEnv(anchor, head, merge), LEDGER_PR_NUMBER: undefined }, anchor)).toEqual(fail('A6'));
  });

  // #825 reviews (7855048459 N1, 7855084732 N2): the local node_modules exemption never applies in ci.
  it('A7: a committed node_modules symlink beside a new correction record', () => {
    const { repo, anchor } = anchored();
    const r = replace(baseLedger()[0] as Record<string, unknown>, seed1Fixed());
    const files = { ...ledgerFile(withEntry(0, seed1Fixed())), ...corrections([r]), node_modules: symlink(tempDir()) };
    const { head, merge } = pullRequest(repo, anchor, files);
    expect(verdict(repo, 'ci', prEnv(anchor, head, merge), anchor)).toEqual(fail('A7'));
  });

  it('A1: a base SHA not in the repository fails closed', () => {
    const { repo, anchor } = anchored();
    const { head, merge } = pullRequest(repo, anchor, { 'x.txt': 'x\n' });
    expect(verdict(repo, 'ci', prEnv('e'.repeat(40), head, merge), anchor)).toEqual(fail('A1'));
  });

  it('reads HEAD, not the working tree, and ignores RELEASE_LEDGER_BASE', () => {
    const { repo, anchor } = anchored();
    const { head, merge } = pullRequest(repo, anchor, { 'x.txt': 'x\n' });
    const clean = run(repo, 'ci', prEnv(anchor, head, merge), anchor);
    writeFileSync(join(repo.root, LEDGER_FILE), text(without(5)));
    expect(run(repo, 'ci', prEnv(anchor, head, merge), anchor)).toEqual(clean);
    expect(run(repo, 'ci', { ...prEnv(anchor, head, merge), RELEASE_LEDGER_BASE: head }, anchor)).toEqual(clean);
    expect(clean.verdict).toBe('pass');
  });
});

describe('ci: sticky against every recorded version', () => {
  const bypassed = () => {
    const { repo, anchor } = anchored();
    const x = repo.commit(ledgerFile(without(5)), [anchor]);
    return { repo, anchor, x };
  };

  // #821 release review N4: stickiness on an intermediate version, not only on the anchor's entries.
  it('A2: an entry appended after the anchor (R), dropped by a bypass X, then an unrelated push Y', () => {
    const { repo, anchor } = anchored();
    const r = repo.commit(ledgerFile([...baseLedger(), burned(6, 46)]), [anchor]);
    const x = repo.commit(ledgerFile(baseLedger()), [r]);
    const y = repo.commit({ 'x.txt': 'y\n' }, [x]);
    repo.checkout(y);
    expect(verdict(repo, 'ci', pushEnv(x, y), anchor)).toEqual(fail('A2'));
  });

  // #821 release review N1: a changed entry is recorded in both forms, so restoring the original stays red; a replace
  // record from the changed value back to the original is the in-band repair.
  it('A2: a bypass X changes entry 5; a PR restoring the original stays red, a replace record back passes', () => {
    const { repo, anchor } = anchored();
    const changed = burned(5, 46, { reason: 'changed by a bypass' });
    const x = repo.commit(ledgerFile(withEntry(3, changed)), [anchor]);
    const restore = pullRequest(repo, x, ledgerFile(baseLedger()));
    const restored = run(repo, 'ci', prEnv(x, restore.head, restore.merge), anchor);
    expect(restored.rules).toEqual(['A2']);
    expect(restored.lines).toContainEqual(expect.stringMatching(new RegExp(`^A2: ${x}: entry 3, versionCode 5`)));
    const corrected = pullRequest(repo, x, { ...ledgerFile(baseLedger()), ...corrections([replace(changed, burned(5, 46))]) });
    expect(verdict(repo, 'ci', prEnv(x, corrected.head, corrected.merge), anchor)).toEqual(pass);
  });

  it('A2: a bypass X, then an unrelated push Y (before = X)', () => {
    const { repo, anchor, x } = bypassed();
    const y = repo.commit({ 'x.txt': 'y\n' }, [x]);
    repo.checkout(y);
    expect(verdict(repo, 'ci', pushEnv(x, y), anchor)).toEqual(fail('A2'));
  });

  it('A2: X and Y pushed together, only Y\'s run checked (X\'s run cancelled)', () => {
    const { repo, anchor, x } = bypassed();
    const y = repo.commit({ 'x.txt': 'y\n' }, [x]);
    repo.checkout(y);
    expect(verdict(repo, 'ci', pushEnv(anchor, y), anchor)).toEqual(fail('A2'));
  });

  it('A2: a PR on the broken base; a forward PR that puts entry 5 back passes', () => {
    const { repo, anchor, x } = bypassed();
    const unrelated = pullRequest(repo, x, { 'x.txt': 'x\n' });
    expect(verdict(repo, 'ci', prEnv(x, unrelated.head, unrelated.merge), anchor)).toEqual(fail('A2'));
    const repair = pullRequest(repo, x, ledgerFile(baseLedger()));
    expect(verdict(repo, 'ci', prEnv(x, repair.head, repair.merge), anchor)).toEqual(pass);
  });
});

describe('ci, push', () => {
  it('passes a squash push with an append; A6 for zero before, a non-ancestor before, HEAD not GITHUB_SHA', () => {
    const { repo, anchor } = anchored();
    const s = repo.commit(ledgerFile([...baseLedger(), burned(6, 46)]), [anchor]);
    const side = repo.commit({ 'x.txt': 'side\n' }, [anchor]);
    repo.checkout(s);
    expect(verdict(repo, 'ci', pushEnv(anchor, s), anchor)).toEqual(pass);
    expect(verdict(repo, 'ci', pushEnv('0'.repeat(40), s), anchor)).toEqual(fail('A6'));
    // #821 CI review N3: the zero check has its own message (without it, the ancestor check still gives A6).
    expect(run(repo, 'ci', pushEnv('0'.repeat(40), s), anchor).lines[0]).toBe('release ledger (ci): A6: before is all zeros');
    expect(verdict(repo, 'ci', pushEnv(side, s), anchor)).toEqual(fail('A6'));
    expect(verdict(repo, 'ci', { ...pushEnv(anchor, s), GITHUB_SHA: side }, anchor)).toEqual(fail('A6'));
  });

  it('A2 on a rebase-shaped history (I appends 6 at schema 99, F fixes it to 46); the squash shape passes', () => {
    const { repo, anchor } = anchored();
    const i = repo.commit(ledgerFile([...baseLedger(), burned(6, 99)]), [anchor]);
    const f = repo.commit(ledgerFile([...baseLedger(), burned(6, 46)]), [i]);
    repo.checkout(f);
    expect(verdict(repo, 'ci', pushEnv(anchor, f), anchor)).toEqual(fail('A2'));
    const s = repo.commit(ledgerFile([...baseLedger(), burned(6, 46)]), [anchor]);
    repo.checkout(s);
    expect(verdict(repo, 'ci', pushEnv(anchor, s), anchor)).toEqual(pass);
  });

  it('a void record that a bypass put on main passes, with a void line', () => {
    const { repo, anchor } = anchored();
    const v = repo.commit(corrections([replace(burned(5, 46), burned(4, 46))]), [anchor]);
    const w = repo.commit({ 'x.txt': 'w\n' }, [v]);
    repo.checkout(w);
    const report = run(repo, 'ci', pushEnv(v, w), anchor);
    expect(report.verdict).toBe('pass');
    expect(report.lines).toContainEqual(expect.stringMatching(/^void: record 0: /));
  });

  it('a record deleted by X and restored by Y passes; an unrelated Y is [A2, A4]', () => {
    const { repo, anchor } = anchored();
    const r = replace(baseLedger()[0] as Record<string, unknown>, seed1Fixed());
    const recorded = repo.commit({ ...ledgerFile(withEntry(0, seed1Fixed())), ...corrections([r]) }, [anchor]);
    const x = repo.commit(corrections([]), [recorded]);
    const restored = repo.commit(corrections([r]), [x]);
    repo.checkout(restored);
    expect(verdict(repo, 'ci', pushEnv(x, restored), anchor)).toEqual(pass);
    const unrelated = repo.commit({ 'x.txt': 'y\n' }, [x]);
    repo.checkout(unrelated);
    expect(verdict(repo, 'ci', pushEnv(x, unrelated), anchor)).toEqual(fail('A2', 'A4'));
  });

  it('X makes the corrections file unparseable; a PR on X restoring it passes', () => {
    const { repo, anchor } = anchored();
    const x = repo.commit({ [CORRECTIONS_FILE]: '[{' }, [anchor]);
    const { head, merge } = pullRequest(repo, x, corrections([]));
    const report = run(repo, 'ci', prEnv(x, head, merge), anchor);
    expect(report.verdict).toBe('pass');
    expect(report.lines).toContain(`version ${x}: skipped: ${CORRECTIONS_FILE} is not JSON`);
  });

  it('a PR restoring a deleted old record plus src/x.ts is not A7 (no new record)', () => {
    const { repo, anchor } = anchored();
    const r = replace(baseLedger()[0] as Record<string, unknown>, seed1Fixed());
    const recorded = repo.commit({ ...ledgerFile(withEntry(0, seed1Fixed())), ...corrections([r]) }, [anchor]);
    const x = repo.commit(corrections([]), [recorded]);
    const { head, merge } = pullRequest(repo, x, { ...corrections([r]), 'src/x.ts': 'x\n' });
    expect(verdict(repo, 'ci', prEnv(x, head, merge), anchor)).toEqual(pass);
  });
});

describe('the anchor', () => {
  it('missing object: A6 in ci, skip cause 5 in local', () => {
    const { repo, anchor } = anchored();
    const s = repo.commit({ 'x.txt': 'x\n' }, [anchor]);
    repo.checkout(s).originMain(s);
    const absent = 'f'.repeat(40);
    expect(run(repo, 'ci', pushEnv(anchor, s), absent).lines[0]).toContain('A6: cause 5: anchor object missing (shallow checkout?)');
    expect(verdict(repo, 'local', {}, absent)).toEqual(skip);
    expect(run(repo, 'local', {}, absent).lines[0]).toContain('(cause 5: anchor object missing');
  });

  it('A6 in both modes when the anchor is only on a second-parent path, or in unrelated history', () => {
    const repo = Repo.create();
    const root = repo.commit({ 'README.md': 'r\n' });
    const side = repo.commit(ledgerFile(baseLedger()), [root]);
    const merged = repo.commit({}, [root, side], side);
    const top = repo.commit({ 'x.txt': 'x\n' }, [merged]);
    repo.checkout(top).originMain(top);
    expect(run(repo, 'ci', pushEnv(merged, top), side).lines[0]).toContain('not on the first-parent path');
    expect(verdict(repo, 'local', {}, side)).toEqual(fail('A6'));
    // Unrelated history: another repository's anchor, fetched in, is not on this first-parent path.
    const other = anchored();
    other.repo.onMain(other.anchor);
    expect(verdict(repo, 'local', {}, other.anchor)).toEqual(skip);
    git(repo.root, ['fetch', '-q', other.repo.root, 'refs/heads/main']);
    expect(verdict(repo, 'local', {}, other.anchor)).toEqual(fail('A6'));
  });
});

describe('local', () => {
  it('skip cause 1: not a git work tree', () => {
    expect(run(tempDir(), 'local', {}, LEDGER_ANCHOR).lines[0]).toBe('release ledger: not checked locally (cause 1: not a git work tree); hosted CI checks it');
  });

  it('skip cause 2: a copy nested in an unrelated repository; a symlinked root is checked', () => {
    const { repo, anchor } = anchored();
    const nested = join(repo.root, 'copy');
    mkdirSync(nested);
    expect(run(nested, 'local', {}, anchor).lines[0]).toContain('(cause 2: ');
    repo.checkout(anchor).originMain(anchor);
    const link = join(tempDir(), 'link');
    symlinkSync(repo.root, link);
    expect(verdict(link, 'local', {}, anchor)).toEqual(pass);
  });

  it('skip cause 3 without origin/main, cause 4 when HEAD shares no history with it; RELEASE_LEDGER_BASE is used', () => {
    const { repo, anchor } = anchored();
    repo.checkout(anchor);
    expect(run(repo, 'local', {}, anchor).lines[0]).toContain('(cause 3: no origin/main)');
    expect(verdict(repo, 'local', { RELEASE_LEDGER_BASE: anchor }, anchor)).toEqual(pass);
    const lonely = repo.commit({ 'x.txt': 'x\n' });
    repo.originMain(lonely);
    expect(run(repo, 'local', {}, anchor).lines[0]).toContain('(cause 4: ');
  });

  it('fails on an N1b edit in the working tree, with origin/main', () => {
    const { repo, anchor } = anchored();
    repo.checkout(anchor).originMain(anchor);
    expect(verdict(repo, 'local', {}, anchor)).toEqual(pass);
    writeFileSync(join(repo.root, LEDGER_FILE), text(withEntry(3, burned(4, 46))));
    expect(verdict(repo, 'local', {}, anchor)).toEqual(fail('A2'));
  });

  it('A7: an untracked file counts, an ignored one does not, a rename reports both paths', () => {
    const { repo, anchor } = anchored();
    const withSource = repo.commit({ '.gitignore': 'ignored.txt\n', 'src/x.ts': 'x\n' }, [anchor]);
    repo.checkout(withSource).originMain(withSource);
    const r = replace(baseLedger()[0] as Record<string, unknown>, seed1Fixed());
    writeFileSync(join(repo.root, LEDGER_FILE), text(withEntry(0, seed1Fixed())));
    writeFileSync(join(repo.root, CORRECTIONS_FILE), text([r]));
    writeFileSync(join(repo.root, 'ignored.txt'), 'i\n');
    expect(verdict(repo, 'local', {}, anchor)).toEqual(pass);
    writeFileSync(join(repo.root, 'untracked.txt'), 'u\n');
    expect(verdict(repo, 'local', {}, anchor)).toEqual(fail('A7'));
    git(repo.root, ['add', 'untracked.txt']);
    git(repo.root, ['rm', '-q', 'untracked.txt', '--cached']);
    git(repo.root, ['clean', '-qf', 'untracked.txt']);
    git(repo.root, ['mv', 'src/x.ts', 'src/y.ts']);
    const report = run(repo, 'local', {}, anchor);
    expect(report.rules).toEqual(['A7']);
    expect(report.lines).toEqual(expect.arrayContaining([expect.stringContaining('src/x.ts'), expect.stringContaining('src/y.ts')]));
  });

  // #821 release review N5: `.gitignore`'s `node_modules/` matches no symlink, and review copies link the shared install.
  it('A7: an untracked node_modules symlink does not count; a staged one, a node_modules file or another name does', () => {
    const { repo, anchor } = anchored();
    const ignoring = repo.commit({ '.gitignore': 'node_modules/\n' }, [anchor]);
    repo.checkout(ignoring).originMain(ignoring);
    writeFileSync(join(repo.root, LEDGER_FILE), text(withEntry(0, seed1Fixed())));
    writeFileSync(join(repo.root, CORRECTIONS_FILE), text([replace(baseLedger()[0] as Record<string, unknown>, seed1Fixed())]));
    symlinkSync(tempDir(), join(repo.root, 'node_modules'));
    expect(verdict(repo, 'local', {}, anchor)).toEqual(pass);
    // #825 reviews: only the untracked list is filtered, and only a path named exactly node_modules.
    git(repo.root, ['add', 'node_modules']);
    expect(verdict(repo, 'local', {}, anchor)).toEqual(fail('A7'));
    git(repo.root, ['rm', '-q', '--cached', 'node_modules']);
    mkdirSync(join(repo.root, 'pkg'));
    symlinkSync(tempDir(), join(repo.root, 'pkg', 'node_modules'));
    expect(verdict(repo, 'local', {}, anchor), 'pkg/node_modules').toEqual(pass);
    for (const name of ['other', 'node_modules.bak', 'my_node_modules']) {
      symlinkSync(tempDir(), join(repo.root, name));
      expect(verdict(repo, 'local', {}, anchor), name).toEqual(fail('A7'));
      rmSync(join(repo.root, name));
    }
    rmSync(join(repo.root, 'node_modules'));
    // #825 review 7855512756 N6 (M11): the name match is case-sensitive. Made after the link above is gone, so a
    // case-insensitive file system has no clash.
    symlinkSync(tempDir(), join(repo.root, 'Node_Modules'));
    expect(verdict(repo, 'local', {}, anchor), 'Node_Modules').toEqual(fail('A7'));
    rmSync(join(repo.root, 'Node_Modules'));
    writeFileSync(join(repo.root, 'node_modules'), 'n\n');
    expect(verdict(repo, 'local', {}, anchor)).toEqual(fail('A7'));
  });
});

describe('clones without full history', () => {
  it('partial clone: local skips with cause 6, ci is A1', () => {
    const { repo, anchor, r, y } = source();
    const partial = clone(repo, ['--filter=blob:none']);
    expect(run(partial, 'local', {}, anchor).lines[0]).toContain('(cause 6: history objects missing (partial clone)');
    expect(verdict(partial, 'ci', pushEnv(r, y), anchor)).toEqual(fail('A1'));
  });

  // #821 CI review N2: a treeless clone fails already at `git log`, which is cause 6 too, not a plain A1 in local.
  it('treeless partial clone: local skips with cause 6, ci is A1', () => {
    const { repo, anchor, r, y } = source();
    const partial = clone(repo, ['--filter=tree:0']);
    expect(run(partial, 'local', {}, anchor).lines[0]).toContain('(cause 6: history objects missing (partial clone)');
    expect(verdict(partial, 'ci', pushEnv(r, y), anchor)).toEqual(fail('A1'));
  });

  it('shallow clone without the anchor: local skips with cause 5', () => {
    const { repo, anchor } = source();
    const shallow = clone(repo, ['--depth', '1']);
    expect(run(shallow, 'local', {}, anchor).lines[0]).toContain('(cause 5: anchor object missing');
  });
});

describe('the CLI (subprocess)', () => {
  const tsx = join(REAL_ROOT, 'node_modules', '.bin', 'tsx');
  const cli = (cwd: string, args: string[], env: Env) =>
    spawnSync(tsx, [join(REAL_ROOT, 'scripts', 'verify-release-ledger.ts'), ...args], { cwd, env: checkerEnv(env) as NodeJS.ProcessEnv, encoding: 'utf8' });

  it('exits 1 on an unknown mode and on ci with a missing variable', () => {
    const dir = tempDir();
    expect(cli(dir, ['bogus'], {}).status).toBe(1);
    expect(cli(dir, [], {}).status).toBe(1);
    expect(cli(dir, ['ci'], { LEDGER_EVENT: 'push' }).status).toBe(1);
  });

  it('ci without the anchor fails closed; on a passing fixture it exits 0 and prints P, the anchor and the verdict', () => {
    const { repo, anchor } = anchored();
    const { head, merge } = pullRequest(repo, anchor, { 'x.txt': 'x\n' });
    const failed = cli(repo.root, ['ci'], prEnv(anchor, head, merge));
    expect(failed.status).toBe(1);
    expect(failed.stdout).toContain(`A6: cause 5: anchor object missing (shallow checkout?): ${LEDGER_ANCHOR}`);
    // The CLI takes no anchor, so the fixture's anchor commit gets the name LEDGER_ANCHOR through a replace ref, and
    // the pushed commit names LEDGER_ANCHOR as its parent.
    git(repo.root, ['update-ref', `refs/replace/${LEDGER_ANCHOR}`, anchor]);
    const pushed = repo.commit(ledgerFile([...baseLedger(), burned(6, 46)]), [LEDGER_ANCHOR]);
    repo.checkout(pushed);
    const passed = cli(repo.root, ['ci'], pushEnv(LEDGER_ANCHOR, pushed));
    expect(passed.stderr).toBe('');
    expect(passed.status).toBe(0);
    expect(passed.stdout).toBe([
      `release ledger (ci, push): P = ${LEDGER_ANCHOR}, anchor = ${LEDGER_ANCHOR}`,
      `version ${LEDGER_ANCHOR}: checked`, 'verdict: pass', '',
    ].join('\n'));
  });
});

describe('T3 structure', () => {
  const workflow = createRequire(__filename)('js-yaml').load(readFileSync(join(REAL_ROOT, '.github/workflows/ci.yml'), 'utf8')) as {
    jobs: Record<string, { steps: { name?: string; run?: string; if?: string; env?: Record<string, string>; with?: Record<string, unknown>; 'continue-on-error'?: unknown }[] }>;
  };
  const steps = workflow.jobs.checks?.steps ?? [];

  it('checks fetches full history and runs the ledger step right after make setup, unconditionally', () => {
    expect(steps.find((step) => step.name === 'Checkout')?.with?.['fetch-depth']).toBe(0);
    const setup = steps.findIndex((step) => step.run === 'make setup');
    const ledger = steps.findIndex((step) => step.name === 'Release ledger is append-only (#820)');
    expect(setup).toBeGreaterThan(0);
    expect(ledger).toBe(setup + 1);
    const step = steps[ledger];
    expect(step?.run).toBe('pnpm exec tsx scripts/verify-release-ledger.ts ci');
    expect(step?.env).toEqual({
      LEDGER_EVENT: '${{ github.event_name }}',
      LEDGER_PR_BASE: '${{ github.event.pull_request.base.sha }}',
      LEDGER_PR_HEAD: '${{ github.event.pull_request.head.sha }}',
      LEDGER_PR_NUMBER: '${{ github.event.pull_request.number }}',
      LEDGER_PUSH_BEFORE: '${{ github.event.before }}',
    });
    expect(step).not.toHaveProperty('if');
    expect(step).not.toHaveProperty('continue-on-error');
  });

  it('make verify lists release-ledger; the anchor is #800 and the CLI passes none', () => {
    expect(readFileSync(join(REAL_ROOT, 'Makefile'), 'utf8')).toMatch(/^verify: .*\brelease-ledger\b/m);
    expect(LEDGER_ANCHOR).toBe('7f40fdc6d1e812be31e4ea86f7a671400cbb457d');
    const cli = readFileSync(join(REAL_ROOT, 'scripts/verify-release-ledger.ts'), 'utf8');
    expect(cli).toContain('checkLedgerRepo({ mode, root, env: process.env })');
    expect(cli).not.toMatch(/anchor\s*[:=]|ANCHOR|process\.argv\[3\]/);
  });
});

describe('isolation', () => {
  it.skipIf(!REAL_IS_REPO)('leaves the real repository unchanged (skipped when it is no git work tree: nothing to protect)', () => {
    expect(realState()).toEqual(BEFORE);
  });
});
