/**
 * Reads the recorded versions of the release ledger from git for the append-only check (#820, spec revision 4): binds
 * the checkout to the CI event (A6), finds P and the first-parent history back to the anchor, and fails closed in `ci`.
 * `local` names a skip cause instead when it has no usable history. Every git call runs in `root`, never elsewhere.
 */
/* eslint-disable security/detect-non-literal-fs-filename -- The paths are the checkout root and its two ledger files. */
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import {
  CORRECTIONS_FILE, LEDGER_FILE, checkLedgerAppend, type LedgerFiles, type LedgerRuleId, type RecordedVersion,
} from './release-ledger-append';

/** #800's commit, which created release-versions.json. Moving it is a gate change (docs/RELEASE.md, anchor move). */
export const LEDGER_ANCHOR = '7f40fdc6d1e812be31e4ea86f7a671400cbb457d';

export type LedgerMode = 'ci' | 'local';
export interface LedgerRepoOptions {
  mode: LedgerMode;
  root: string;
  env: Readonly<Record<string, string | undefined>>;
  anchor?: string;
}
export interface LedgerReport { verdict: 'pass' | 'fail' | 'skip'; rules: LedgerRuleId[]; lines: string[] }

const SHA = /^[0-9a-f]{40}$/;
const ZERO = '0'.repeat(40);
const FILES = [LEDGER_FILE, CORRECTIONS_FILE];

/** Ends the check early: a local skip cause, or a fail with one rule. */
class Stop extends Error {
  constructor(readonly verdict: 'skip' | 'fail', readonly rule: LedgerRuleId | undefined, readonly reason: string) {
    super(reason);
  }
}

interface GitResult { ok: boolean; status: number | null; out: string }
type Git = (...args: string[]) => GitResult;

function gitRunner(root: string, env: LedgerRepoOptions['env']): Git {
  const childEnv: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) if (value !== undefined) childEnv[name] = value;
  // No lazy fetch: a partial clone must not reach the network for a missing object (CI-B3, mutation 18).
  childEnv.GIT_NO_LAZY_FETCH = '1';
  return (...args) => {
    const run = spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, env: childEnv as NodeJS.ProcessEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return { ok: run.status === 0, status: run.status, out: typeof run.stdout === 'string' ? run.stdout : '' };
  };
}

/** Local: a skip with its cause number; ci: a fail with the rule the spec assigns to that cause. */
function cause(mode: LedgerMode, ciRule: LedgerRuleId, text: string): Stop {
  return mode === 'local' ? new Stop('skip', undefined, text) : new Stop('fail', ciRule, text);
}

/** Causes 1 and 2: root must be the top of its own work tree, compared as real paths (CI R2-N1). */
function checkWorkTree(git: Git, root: string, mode: LedgerMode): void {
  const top = git('rev-parse', '--show-toplevel');
  if (!top.ok) throw cause(mode, 'A1', 'cause 1: not a git work tree');
  let same: boolean;
  try {
    same = realpathSync(root) === realpathSync(top.out.trim());
  } catch {
    same = false;
  }
  if (!same) throw cause(mode, 'A1', `cause 2: the work tree root is ${top.out.trim()}, not this checkout`);
}

// `cat-file -t`, not `-e`: both fail on a missing object, and `-t` resolves replace refs as `git log` does, so the
// existence check and the history walk agree (T2 gives the CLI the real anchor name through a fixture replace ref).
const commitExists = (git: Git, sha: string) => git('cat-file', '-t', sha).out.trim() === 'commit';

function revParse(git: Git, rev: string): string {
  const parsed = git('rev-parse', '--verify', '-q', `${rev}^{commit}`);
  if (!parsed.ok) throw new Stop('fail', 'A1', `cannot read ${rev}`);
  return parsed.out.trim();
}

function required(env: LedgerRepoOptions['env'], name: string, pattern: RegExp): string {
  const value = env[name];
  if (value === undefined || !pattern.test(value)) throw new Stop('fail', 'A6', `${name} is missing or malformed`);
  return value;
}

interface Base { p: string; prNumber?: number; event: string }

/** ci: P only from the event, and the checkout bound to it (A6). Never reads origin/main or RELEASE_LEDGER_BASE. */
function ciBase(git: Git, env: LedgerRepoOptions['env']): Base {
  const sha = required(env, 'GITHUB_SHA', SHA);
  const event = env.LEDGER_EVENT;
  if (event !== 'pull_request' && event !== 'push') throw new Stop('fail', 'A6', `LEDGER_EVENT ${String(event)} is not pull_request or push`);
  const head = revParse(git, 'HEAD');
  if (head !== sha) throw new Stop('fail', 'A6', `HEAD ${head} is not GITHUB_SHA ${sha}`);
  if (event === 'pull_request') {
    const base = required(env, 'LEDGER_PR_BASE', SHA);
    const prHead = required(env, 'LEDGER_PR_HEAD', SHA);
    const prNumber = Number(required(env, 'LEDGER_PR_NUMBER', /^[1-9][0-9]*$/));
    if (!commitExists(git, base)) throw new Stop('fail', 'A1', `base.sha ${base} is not in the checkout`);
    const parents = git('rev-parse', 'HEAD^@').out.trim().split('\n');
    if (parents.join(' ') !== `${base} ${prHead}`) throw new Stop('fail', 'A6', `HEAD's parents ${parents.join(' ')} are not [base.sha, head.sha]`);
    return { p: base, prNumber, event };
  }
  const before = required(env, 'LEDGER_PUSH_BEFORE', SHA);
  if (before === ZERO) throw new Stop('fail', 'A6', 'before is all zeros');
  if (!git('merge-base', '--is-ancestor', before, 'HEAD').ok) throw new Stop('fail', 'A6', `before ${before} is not an ancestor of HEAD`);
  return { p: revParse(git, 'HEAD^1'), event };
}

/** local: RELEASE_LEDGER_BASE if set, else the merge-base with origin/main (causes 3 and 4). */
function localBase(git: Git, env: LedgerRepoOptions['env']): Base {
  const override = env.RELEASE_LEDGER_BASE;
  if (override !== undefined && override !== '') return { p: revParse(git, override), event: 'P from RELEASE_LEDGER_BASE' };
  if (!git('rev-parse', '--verify', '-q', 'origin/main^{commit}').ok) throw new Stop('skip', undefined, 'cause 3: no origin/main');
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (!base.ok) throw new Stop('skip', undefined, 'cause 4: git merge-base HEAD origin/main failed');
  return { p: base.out.trim(), event: 'P from merge-base with origin/main' };
}

/** The first-parent commits that changed either file, from P down to the anchor, with P itself first. */
function history(git: Git, p: string, anchor: string, mode: LedgerMode): string[] {
  if (!commitExists(git, anchor)) throw cause(mode, 'A6', `cause 5: anchor object missing (shallow checkout?): ${anchor}`);
  const log = git('log', '--first-parent', '--format=%H', p, '--', ...FILES);
  // A treeless partial clone already lacks the trees `log` compares: cause 6 like a missing blob (#821 CI N2).
  if (!log.ok && partialClone(git)) throw cause(mode, 'A1', `cause 6: history objects missing (partial clone) before ${p}`);
  if (!log.ok) throw new Stop('fail', 'A1', `git log from ${p} failed`);
  const commits = log.out.split('\n').filter((line) => line !== '');
  const at = commits.indexOf(anchor);
  if (at < 0) {
    throw new Stop('fail', 'A6', `anchor ${anchor} not on the first-parent path (rewritten history, or a stacked base that reaches #800 only through a second parent)`);
  }
  const chain = commits.slice(0, at + 1);
  return chain[0] === p ? chain : [p, ...chain];
}

function partialClone(git: Git): boolean {
  return git('config', '--get', 'remote.origin.promisor').ok || git('config', '--get', 'extensions.partialClone').ok;
}

/** A file at a commit, or null when the commit's tree has no such path. A missing object is never "absent". */
function readAt(git: Git, commit: string, file: string, mode: LedgerMode): string | null {
  const missing = () => (partialClone(git)
    ? cause(mode, 'A1', `cause 6: history objects missing (partial clone) at ${commit}`)
    : new Stop('fail', 'A1', `git cannot read ${commit}:${file}`));
  if (!git('cat-file', '-e', `${commit}^{tree}`).ok) throw missing();
  const blob = git('rev-parse', '--verify', '-q', `${commit}:${file}`);
  if (!blob.ok) return null;
  const text = git('cat-file', 'blob', blob.out.trim());
  if (!text.ok) throw missing();
  return text.out;
}

function readWorkingTree(root: string, file: string): string | null {
  try {
    return readFileSync(join(root, file), 'utf8');
  } catch {
    return null;
  }
}

function lines(git: Git, ...args: string[]): string[] {
  const run = git(...args);
  if (!run.ok) throw new Stop('fail', 'A1', `git ${args.join(' ')} failed`);
  return run.out.split('\n').filter((line) => line !== '');
}

/**
 * Local only: an untracked symlink named node_modules is a copy linked to a shared install, not a change. `.gitignore`'s
 * `node_modules/` matches only a directory, so git lists the link (#821 release review N5). Any other path still counts.
 */
function linkedInstall(root: string, path: string): boolean {
  if (path.split('/').at(-1) !== 'node_modules') return false;
  try {
    return lstatSync(join(root, path)).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * A7's path set: ci compares P with HEAD; local compares P with the working tree, untracked unignored files included,
 * except an untracked symlink named exactly node_modules (a linked install; see linkedInstall). ci has no such exemption.
 */
function changedPaths(git: Git, root: string, p: string, mode: LedgerMode): string[] {
  if (mode === 'ci') return lines(git, 'diff', '--name-only', '--no-renames', p, 'HEAD');
  const untracked = lines(git, 'ls-files', '--others', '--exclude-standard').filter((path) => !linkedInstall(root, path));
  return [...lines(git, 'diff', '--name-only', '--no-renames', p), ...untracked];
}

function check(options: LedgerRepoOptions): LedgerReport {
  const { mode, root, env } = options;
  const anchor = options.anchor ?? LEDGER_ANCHOR;
  const git = gitRunner(root, env);
  checkWorkTree(git, root, mode);
  const base = mode === 'ci' ? ciBase(git, env) : localBase(git, env);
  const commits = history(git, base.p, anchor, mode);
  const versions: RecordedVersion[] = commits.map((commit) => ({
    commit, ledger: readAt(git, commit, LEDGER_FILE, mode), corrections: readAt(git, commit, CORRECTIONS_FILE, mode),
  }));
  const head: LedgerFiles = mode === 'ci'
    ? { ledger: readAt(git, 'HEAD', LEDGER_FILE, mode), corrections: readAt(git, 'HEAD', CORRECTIONS_FILE, mode) }
    : { ledger: readWorkingTree(root, LEDGER_FILE), corrections: readWorkingTree(root, CORRECTIONS_FILE) };
  const result = checkLedgerAppend({
    head, versions, changedPaths: changedPaths(git, root, base.p, mode), ...(base.prNumber === undefined ? {} : { prNumber: base.prNumber }),
  });
  const verdict = result.rules.length === 0 ? 'pass' : 'fail';
  return {
    verdict, rules: result.rules,
    lines: [`release ledger (${mode}, ${base.event}): P = ${base.p}, anchor = ${anchor}`, ...result.lines, `verdict: ${verdict}`],
  };
}

/** The append-only check of release-versions.json in the repository at `root`. */
export function checkLedgerRepo(options: LedgerRepoOptions): LedgerReport {
  try {
    return check(options);
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    if (error.verdict === 'skip') {
      return { verdict: 'skip', rules: [], lines: [`release ledger: not checked locally (${error.reason}); hosted CI checks it`, 'verdict: skip'] };
    }
    const rule = error.rule ?? 'A1';
    return { verdict: 'fail', rules: [rule], lines: [`release ledger (${options.mode}): ${rule}: ${error.reason}`, 'verdict: fail'] };
  }
}
