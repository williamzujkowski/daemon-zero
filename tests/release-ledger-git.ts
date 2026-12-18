/**
 * Isolated git fixtures for the append-only ledger specs (#820, T2): repositories under mkdtemp built with
 * `git commit-tree`, an explicit scrubbed environment for every git call and CLI child, and no remote or fetch.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CORRECTIONS_FILE, LEDGER_FILE } from '../scripts/release-ledger-append';
import { baseLedger, burned, text } from './release-ledger-fixtures';

export type Env = Record<string, string | undefined>;
const SCRUBBED = /^(GIT_|GITHUB_|LEDGER_)|^(RELEASE_LEDGER_BASE|CI)$/;

/** process.env without every GIT_*, GITHUB_*, LEDGER_*, RELEASE_LEDGER_BASE and CI, plus the fixed isolation settings. */
export function scrubbedEnv(extra: Env = {}): Env {
  const env: Env = {};
  for (const [name, value] of Object.entries(process.env)) if (!SCRUBBED.test(name)) env[name] = value;
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_NO_LAZY_FETCH: '1', ...extra };
}

const FLAGS = ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', 'user.name=ledger fixture', '-c', 'user.email=fixture@example.invalid'];

/** Runs fixture git in `cwd`; throws with stderr on failure. */
export function git(cwd: string, args: readonly string[], options: { env?: Env; input?: string } = {}): string {
  const run = spawnSync('git', [...FLAGS, ...args], { cwd, env: (options.env ?? scrubbedEnv()) as NodeJS.ProcessEnv, input: options.input, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${run.stderr}`);
  return run.stdout.trim();
}

const made: string[] = [];

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-820-'));
  made.push(dir);
  return dir;
}

export function removeTempDirs(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** A file's content, null to remove the path, or a symlink to `target` (mode 120000). */
export type Files = Record<string, string | null | { symlink: string }>;
export const symlink = (target: string) => ({ symlink: target });

export class Repo {
  constructor(readonly root: string) {}

  static create(dir = tempDir()): Repo {
    git(dir, ['init', '-q']);
    return new Repo(dir);
  }

  /** A commit whose tree is `start`'s (default: the first parent's) with `files` written (null removes a path). */
  commit(files: Files, parents: readonly string[] = [], start: string | undefined = parents[0]): string {
    const env = scrubbedEnv({ GIT_INDEX_FILE: join(this.root, '.git', 'fixture-index') });
    git(this.root, start === undefined ? ['read-tree', '--empty'] : ['read-tree', start], { env });
    for (const [path, content] of Object.entries(files)) {
      if (content === null) {
        git(this.root, ['update-index', '--force-remove', path], { env });
        continue;
      }
      const link = typeof content === 'object';
      const blob = git(this.root, ['hash-object', '-w', '--stdin'], { input: link ? content.symlink : content });
      git(this.root, ['update-index', '--add', '--cacheinfo', `${link ? '120000' : '100644'},${blob},${path}`], { env });
    }
    const tree = git(this.root, ['write-tree'], { env });
    return git(this.root, ['commit-tree', tree, ...parents.flatMap((parent) => ['-p', parent]), '-m', 'fixture']);
  }

  /** HEAD detached at `sha`, with index and working tree reset to it. */
  checkout(sha: string): this {
    git(this.root, ['update-ref', '--no-deref', 'HEAD', sha]);
    git(this.root, ['reset', '-q', '--hard', 'HEAD']);
    return this;
  }

  /** refs/heads/main at `sha` and HEAD on it, so a clone of this repository checks it out. */
  onMain(sha: string): this {
    git(this.root, ['update-ref', 'refs/heads/main', sha]);
    git(this.root, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    git(this.root, ['reset', '-q', '--hard', 'HEAD']);
    return this;
  }

  originMain(sha: string): this {
    git(this.root, ['update-ref', 'refs/remotes/origin/main', sha]);
    return this;
  }
}

export const ledgerFile = (ledger: unknown): Files => ({ [LEDGER_FILE]: text(ledger) });

/**
 * A repository whose first commit (the fixture's anchor) creates the ledger B and an empty corrections file. With
 * `bare`, the anchor has no corrections file, as #800's commit has none.
 */
export function anchored(bare = false): { repo: Repo; anchor: string } {
  const repo = Repo.create();
  const corrections: Files = bare ? {} : { [CORRECTIONS_FILE]: text([]) };
  const anchor = repo.commit({ ...ledgerFile(baseLedger()), ...corrections, 'README.md': 'fixture\n' });
  return { repo, anchor };
}

/** A PR on `base` changing `files`, and GitHub's test merge commit (parents [base, head], the head's tree). */
export function pullRequest(repo: Repo, base: string, files: Files): { head: string; merge: string } {
  const head = repo.commit(files, [base]);
  const merge = repo.commit({}, [base, head], head);
  repo.checkout(merge);
  return { head, merge };
}

export const prEnv = (base: string, head: string, merge: string, number = '42'): Env => ({
  LEDGER_EVENT: 'pull_request', GITHUB_SHA: merge, LEDGER_PR_BASE: base, LEDGER_PR_HEAD: head, LEDGER_PR_NUMBER: number,
});

export const pushEnv = (before: string, head: string): Env => ({ LEDGER_EVENT: 'push', GITHUB_SHA: head, LEDGER_PUSH_BEFORE: before });

/** A source repository anchor (B) → R (B + 6) → Y (unrelated), on main, served over file:// with filters allowed. */
export function servedSource(): { repo: Repo; anchor: string; r: string; y: string } {
  const { repo, anchor } = anchored();
  const r = repo.commit(ledgerFile([...baseLedger(), burned(6, 46)]), [anchor]);
  const y = repo.commit({ 'x.txt': 'y\n' }, [r]);
  repo.onMain(y);
  git(repo.root, ['config', 'uploadpack.allowFilter', 'true']);
  git(repo.root, ['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  return { repo, anchor, r, y };
}

/** A clone of `src` with `flags`. Its own checkout fetches HEAD's objects, so only this call may lazy-fetch. */
export function clone(src: Repo, flags: readonly string[]): Repo {
  const dir = join(tempDir(), 'clone');
  git(tempDir(), ['clone', '-q', ...flags, `file://${src.root}`, dir], { env: scrubbedEnv({ GIT_NO_LAZY_FETCH: undefined }) });
  return new Repo(dir);
}
