/**
 * scripts/apt-drop-third-party-ci.sh, which takes the runner image's packages.microsoft.com apt sources out of apt's view
 * before CI runs apt (#669, #744; a 403 from that source failed `pages (3/3)` twice on main f13be41). Run without root on a
 * scratch sources.list.d through the script's APT_DROP_* variables; the real paths, host and sudo are pinned below, and so
 * is the step that runs it before every apt use in every workflow, so the guard cannot be dropped silently.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

const root = join(__dirname, '..');
const script = join(root, 'scripts', 'apt-drop-third-party-ci.sh');
const DROP_RUN = 'bash scripts/apt-drop-third-party-ci.sh';
const scratch: string[] = [];
// Every path here is this spec's scratch directory or the repository's own files, never input.
/* eslint-disable security/detect-non-literal-fs-filename */
const read = (path: string) => readFileSync(path, 'utf8');

/** A scratch sources.list.d holding the given files, and the directory the script should move dropped ones to. */
function tree(files: Record<string, string>): { parts: string; away: string } {
  const dir = mkdtempSync(join(tmpdir(), 'daemon-zero-apt-drop-'));
  scratch.push(dir);
  const parts = join(dir, 'sources.list.d');
  mkdirSync(parts);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(parts, name), text);
  return { parts, away: join(dir, 'dropped') };
}
const list = (path: string) => (existsSync(path) ? readdirSync(path).sort() : []);
/** Two sources that cannot be read: a directory with a source's name, and a link to nothing. */
function unreadable(parts: string): void {
  mkdirSync(join(parts, 'directory.list'));
  symlinkSync(join(parts, 'absent'), join(parts, 'dangling.sources'));
}
/* eslint-enable security/detect-non-literal-fs-filename */

function drop(parts: string, away: string) {
  return spawnSync('bash', [script], { encoding: 'utf8', env: { ...process.env, APT_DROP_SUDO: '', APT_DROP_PARTS: parts, APT_DROP_AWAY: away } });
}
afterEach(() => { for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true }); });

// The hosted ubuntu-26.04 image's shapes: Ubuntu's archives through a mirror list, Microsoft's in one-line and deb822 form.
const UBUNTU = 'Types: deb\nURIs: mirror+file:/etc/apt/apt-mirrors.txt\nSuites: resolute resolute-updates\nComponents: main universe\n';
const MICROSOFT = 'deb [arch=amd64,signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/ubuntu/26.04/prod resolute main\n';
const MICROSOFT_822 = 'Types: deb\nURIs: https://packages.microsoft.com/repos/azure-cli/\nSuites: resolute\nComponents: main\n';

describe('apt-drop-third-party-ci.sh', () => {
  it('moves every source naming only packages.microsoft.com, whatever its file name, and keeps the rest', () => {
    const { parts, away } = tree({ 'ubuntu.sources': UBUNTU, 'microsoft-prod.list': MICROSOFT, 'zz-other-name.sources': MICROSOFT_822,
      'ppa.list': '# deb https://packages.microsoft.com/x resolute main\ndeb https://ppa.launchpadcontent.net/x/ubuntu resolute main\n',
      'archive.list': 'deb http://archive.ubuntu.com/ubuntu resolute main\n', 'notes.txt': MICROSOFT });
    const run = drop(parts, away);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(list(away)).toEqual(['microsoft-prod.list', 'zz-other-name.sources']);
    // ppa.list's Microsoft line is commented out, and apt reads neither the .txt file nor anything outside these names.
    expect(list(parts)).toEqual(['archive.list', 'notes.txt', 'ppa.list', 'ubuntu.sources']);
    expect(run.stdout).toContain('2 source file(s) dropped');
  });

  it('leaves a file that also names an Ubuntu archive in place, with a warning, so apt still sees and fails on it', () => {
    const { parts, away } = tree({ 'mixed.list': `${MICROSOFT}deb http://archive.ubuntu.com/ubuntu resolute main\n` });
    const run = drop(parts, away);
    expect(run.status).toBe(0);
    expect(list(parts)).toEqual(['mixed.list']);
    expect(list(away)).toEqual([]);
    expect(run.stdout).toContain('::warning::apt-drop:');
  });

  it('ignores commented-out lines: an active Microsoft line beside a commented-out Ubuntu one is dropped (#756 N3)', () => {
    const { parts, away } = tree({ 'commented.list': `${MICROSOFT}# deb http://archive.ubuntu.com/ubuntu resolute main\n`,
      'commented.sources': `${MICROSOFT_822}#URIs: http://archive.ubuntu.com/ubuntu\n` });
    const run = drop(parts, away);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(list(away)).toEqual(['commented.list', 'commented.sources']);
  });

  // The #754 review's reproductions (7767053218): before #756 each file was dropped whole, its Ubuntu source with it.
  it('keeps a file that also holds a URI in another scheme, or an Ubuntu host in upper case, with a warning', () => {
    const ubuntu = {
      'mirror.list': 'deb mirror://mirrors.ubuntu.com/mirrors.txt resolute main\n',
      'ftp.list': 'deb ftp://ftp.ubuntu.com/ubuntu resolute main\n',
      'upper.list': 'deb HTTP://ARCHIVE.UBUNTU.COM/ubuntu resolute main\n',
      'mirror-file.sources': `${UBUNTU}\n`,
      'cdrom.list': 'deb cdrom:[Ubuntu 26.04]/ resolute main\n',
      'tor.list': 'deb tor+https://archive.ubuntu.com/ubuntu resolute main\n',
    };
    const { parts, away } = tree(Object.fromEntries(Object.entries(ubuntu).map(([name, text]) =>
      [name, name.endsWith('.sources') ? `${MICROSOFT_822}\n${text}` : `${MICROSOFT}${text}`])));
    const run = drop(parts, away);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(list(away)).toEqual([]);
    expect(list(parts)).toEqual(Object.keys(ubuntu).sort());
    expect(run.stdout.split('\n').filter((line) => line.startsWith('::warning::apt-drop:'))).toHaveLength(6);
    expect(run.stdout).toContain("it also has URIs in another scheme (mirror)");
    expect(run.stdout).toContain("it also has hosts not in 'packages.microsoft.com' (archive.ubuntu.com)");
  });

  // apt 2.8.4 reads a double-quoted URI as a live source (#758 review 7769478369, B1).
  it('reads a double-quoted URI: a quoted Ubuntu source keeps the file, a quoted Microsoft one is still dropped', () => {
    const { parts, away } = tree({
      'quoted-mixed.list': `${MICROSOFT}deb "http://archive.ubuntu.com/ubuntu" noble main\n`,
      'quoted-options.list': `${MICROSOFT}deb [trusted=yes] "http://archive.ubuntu.com/ubuntu" noble main\n`,
      'quoted-microsoft.list': 'deb [arch=amd64] "https://packages.microsoft.com/ubuntu/26.04/prod" resolute main\n',
    });
    const run = drop(parts, away);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(list(away)).toEqual(['quoted-microsoft.list']);
    expect(list(parts)).toEqual(['quoted-mixed.list', 'quoted-options.list']);
    expect(run.stdout).toContain("hosts not in 'packages.microsoft.com' (archive.ubuntu.com)");
  });

  // apt 2.8.4 rejects these lines, so neither is a working source, but an Ubuntu URI in one still keeps its file (#758
  // review 7769478369, N3). A URI ends at its closing quote, so a quoted Microsoft URI with no path is still dropped.
  it('reads a URI glued to an option list\'s `]` or in single quotes, and ends a URI at its closing quote', () => {
    const { parts, away } = tree({
      'glued-mixed.list': `${MICROSOFT}deb [trusted=yes]http://archive.ubuntu.com/ubuntu noble main\n`,
      'single-mixed.list': `${MICROSOFT}deb 'http://archive.ubuntu.com/ubuntu' noble main\n`,
      'single-mixed.sources': `${MICROSOFT_822}URIs: 'http://archive.ubuntu.com/ubuntu'\n`,
      'glued-microsoft.list': 'deb [arch=amd64]https://packages.microsoft.com/ubuntu/26.04/prod resolute main\n',
      'double-bare.list': 'deb "https://packages.microsoft.com" resolute main\n',
      'single-bare.list': "deb 'https://packages.microsoft.com' resolute main\n",
    });
    const run = drop(parts, away);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(list(away)).toEqual(['double-bare.list', 'glued-microsoft.list', 'single-bare.list']);
    expect(list(parts)).toEqual(['glued-mixed.list', 'single-mixed.list', 'single-mixed.sources']);
    expect(run.stdout.split('\n').filter((line) => line.includes("hosts not in 'packages.microsoft.com' (archive.ubuntu.com)"))).toHaveLength(3);
  });

  it('matches the scheme and the host without case', () => {
    const { parts, away } = tree({ 'upper.list': 'deb HTTPS://Packages.Microsoft.COM/ubuntu/26.04/prod resolute main\n' });
    const run = drop(parts, away);
    expect([run.status, list(away)]).toEqual([0, ['upper.list']]);
  });

  it('keeps a source it cannot read, and says so', () => {
    const { parts, away } = tree({ 'microsoft-prod.list': MICROSOFT });
    unreadable(parts);
    const run = drop(parts, away);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(list(away)).toEqual(['microsoft-prod.list']);
    expect(list(parts)).toEqual(['dangling.sources', 'directory.list']);
    expect(run.stdout).toContain(`::warning::apt-drop: could not read ${join(parts, 'directory.list')}; it is left in place`);
    expect(run.stdout).toContain(`::warning::apt-drop: could not read ${join(parts, 'dangling.sources')}; it is left in place`);
  });

  it('is a no-op on a second run and on a machine without the directory', () => {
    const { parts, away } = tree({ 'microsoft-prod.list': MICROSOFT });
    expect(drop(parts, away).status).toBe(0);
    const again = drop(parts, away);
    expect([again.status, list(away)]).toEqual([0, ['microsoft-prod.list']]);
    expect(again.stdout).toContain('0 source file(s) dropped');
    const missing = drop(join(parts, 'absent'), away);
    expect([missing.status, missing.stdout]).toEqual([0, expect.stringContaining('nothing to drop')]);
  });

  it('defaults to sudo, the real sources.list.d and packages.microsoft.com alone', () => {
    const text = read(script);
    for (const line of ['SUDO="${APT_DROP_SUDO-sudo}"', 'PARTS="${APT_DROP_PARTS-/etc/apt/sources.list.d}"',
      'HOSTS="${APT_DROP_HOSTS-packages.microsoft.com}"']) expect(text).toContain(line);
    // Nothing that would let apt pass over a failing Ubuntu archive.
    expect(text).not.toMatch(/allow-(insecure|unauthenticated|releaseinfo)|Acquire::/);
  });
});

// Every workflow, parsed: a step that runs apt, or Playwright's --with-deps or install-deps (which run apt-get update),
// must come after an unconditional drop step in the same job.
const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));
const Step = z.looseObject({
  name: z.string().optional(), run: z.string().optional(), if: z.unknown().optional(), 'continue-on-error': z.unknown().optional(),
});
const Steps = z.object({ jobs: z.record(z.string(), z.looseObject({ steps: z.array(Step).optional() })) });
// apt, apt-get, aptitude, dpkg or add-apt-repository (which runs apt update) as a command word, bare or by path
// (/usr/bin/apt-get), but not apt-drop-... or aapt2; or Playwright's two ways to run apt.
const USES_APT = /(^|[\s;&|(`'"/])(apt|apt-get|aptitude|dpkg|add-apt-repository)(\s|$)|--with-deps|\binstall-deps\b/m;
// A repository shell script a command names, wherever it is named (bash, source, ./, a wrapper's argument).
const SCRIPT_REF = /\bscripts\/[\w.-]+\.sh\b/g;
const MAKE = /(^|[\s;&|(])make(\s|$)/m;

/** Text with whole-line shell and make comments removed: a comment that mentions apt runs nothing. */
const code = (text: string) => text.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');

/**
 * Whether running `text` can reach apt: in the text itself, in a repository script it names, or, when it runs make, in
 * the Makefile (every target, not only the one named) and the scripts that names; followed to the end. Not followed:
 * `uses:` actions, programs in other languages (tsx, python), package.json scripts and commands built at run time.
 */
function reachesApt(text: string, readFile: (path: string) => string, seen = new Set<string>()): boolean {
  const body = code(text);
  if (USES_APT.test(body)) return true;
  const next = [...body.matchAll(SCRIPT_REF)].map(([path]) => path).filter((path) => path !== 'scripts/apt-drop-third-party-ci.sh');
  if (MAKE.test(body)) next.push('Makefile');
  return next.some((path) => {
    if (seen.has(path)) return false;
    seen.add(path);
    return reachesApt(readFile(path), readFile, seen);
  });
}

/** A drop step counts only when it always runs and its failure fails the job (#756). */
const isDrop = (step: z.infer<typeof Step>) => step.run?.trim() === DROP_RUN;
const unconditional = (step: z.infer<typeof Step>) => step.if === undefined && step['continue-on-error'] === undefined;

/** For each step that reaches apt, `workflow/job: step` and whether an unconditional drop step runs earlier in its job. */
function aptSteps(workflows: Record<string, string>, readFile = readRepo): { where: string; guarded: boolean }[] {
  return Object.entries(workflows).flatMap(([file, text]) => Object.entries(Steps.parse(load(text)).jobs).flatMap(([job, entry]) => {
    const steps = entry.steps ?? [];
    const dropAt = steps.findIndex((each) => isDrop(each) && unconditional(each));
    return steps.flatMap((each, at) => (each.run !== undefined && !isDrop(each) && reachesApt(each.run, readFile)
      ? [{ where: `${file}/${job}: ${each.name ?? each.run}`, guarded: dropAt >= 0 && dropAt < at }] : []));
  }));
}
// Paths the repository's own workflows and scripts name.
function readRepo(path: string): string { return read(join(root, path)); }

describe('the workflows', () => {
  const dir = join(root, '.github', 'workflows');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's own workflow directory
  const workflows = Object.fromEntries(readdirSync(dir).filter((name) => /\.ya?ml$/.test(name)).map((name) => [name, read(join(dir, name))]));

  it('drop the third-party sources before every step that reaches apt or playwright install --with-deps', () => {
    const found = aptSteps(workflows);
    // The four browser installs this guard was added for; a new apt step joins the list and needs the drop step too.
    expect(found.map(({ where }) => where)).toEqual([
      'ci.yml/e2e: Install E2E browser', 'ci.yml/pages: Install E2E browser',
      'live-journey.yml/journey: Install E2E browser', 'ui-atlas.yml/atlas: Install E2E browser',
    ]);
    expect(found.filter(({ guarded }) => !guarded).map(({ where }) => where)).toEqual([]);
    // And no drop step anywhere is conditional or allowed to fail.
    for (const text of Object.values(workflows)) {
      for (const entry of Object.values(Steps.parse(load(text)).jobs)) {
        for (const each of (entry.steps ?? []).filter(isDrop)) expect(unconditional(each), JSON.stringify(each)).toBe(true);
      }
    }
  });

  it('flags an install whose drop step was removed, moved after it, or made conditional (the mutation check)', () => {
    const job = (steps: string) => `jobs:\n  j:\n    steps:\n${steps}`;
    const drop = `      - name: Drop\n        run: ${DROP_RUN}\n`;
    const install = '      - name: Install\n        run: pnpm exec playwright install --with-deps chromium\n';
    expect(aptSteps({ 'w.yml': job(drop + install) })).toEqual([{ where: 'w.yml/j: Install', guarded: true }]);
    expect(aptSteps({ 'w.yml': job(install) })).toEqual([{ where: 'w.yml/j: Install', guarded: false }]);
    expect(aptSteps({ 'w.yml': job(install + drop) })).toEqual([{ where: 'w.yml/j: Install', guarded: false }]);
    // The #754 reviews' M2 and M4 (7767053218, 7767054349): a drop step that may not run, or may fail unnoticed.
    for (const extra of ['        if: false\n', "        if: github.event_name == 'push'\n", '        continue-on-error: true\n']) {
      expect(aptSteps({ 'w.yml': job(drop + extra + install) }), extra).toEqual([{ where: 'w.yml/j: Install', guarded: false }]);
    }
  });

  it('finds apt run directly, through Playwright, through a repository script, or through make', () => {
    const files: Record<string, string> = {
      'scripts/bootstrap.sh': '#!/usr/bin/env bash\nsudo apt-get update\n',
      'scripts/outer.sh': '#!/usr/bin/env bash\nsource scripts/inner.sh\n',
      'scripts/inner.sh': 'dpkg --configure -a\n',
      'scripts/quiet.sh': '# runs apt-get only in this comment\necho done\n',
      'scripts/loop-a.sh': 'bash scripts/loop-b.sh\n', 'scripts/loop-b.sh': 'bash scripts/loop-a.sh\n',
      Makefile: 'setup:\n\tbash scripts/bootstrap.sh\n',
    };
    const readFile = (path: string) => files[path] ?? '';
    const reaches = (run: string) => reachesApt(run, readFile);
    for (const run of ['sudo apt-get update', 'apt install -y x', 'sudo aptitude install x', 'sudo dpkg -i x.deb', 'x && apt update',
      'pnpm exec playwright install-deps chromium', 'sudo /usr/bin/apt-get update', 'sudo add-apt-repository -y ppa:x/y',
       'pnpm exec playwright install --with-deps', 'bash scripts/bootstrap.sh',
      './scripts/outer.sh', 'bash scripts/retry-with-timeout.sh 60 2 bash scripts/bootstrap.sh', 'make setup']) {
      expect(reaches(run), run).toBe(true);
    }
    for (const run of ['bash scripts/apt-drop-third-party-ci.sh', './scripts/apt-drop-third-party-ci.sh', 'aapt2 dump badging x.apk', '/opt/sdk/aapt2 dump x', 'echo apt-get-free', 'bash scripts/quiet.sh',
      'bash scripts/loop-a.sh', 'pnpm exec vitest run']) {
      expect(reaches(run), run).toBe(false);
    }
    // The real tree: the Makefile and every script it names run no apt today, so every `make` step is clear.
    expect(reachesApt('make setup', readRepo)).toBe(false);
    expect(reachesApt('bash scripts/android-release-ci.sh', readRepo)).toBe(false);
    expect(reachesApt('bash scripts/bootstrap-ubuntu.sh', readRepo)).toBe(true);
  });
});
