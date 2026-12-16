/**
 * scripts/apt-drop-third-party-ci.sh, which takes the runner image's packages.microsoft.com apt sources out of apt's view
 * before CI runs apt (#669, #744; a 403 from that source failed `pages (3/3)` twice on main f13be41). Run without root on a
 * scratch sources.list.d through the script's APT_DROP_* variables; the real paths, host and sudo are pinned below, and so
 * is the step that runs it before every apt use in every workflow, so the guard cannot be dropped silently.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    // A commented-out Microsoft line does not count, and apt reads neither the .txt file nor anything outside these names.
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

// Every workflow, parsed: a step that runs apt, or Playwright's --with-deps (which runs apt-get update), must come after
// the drop step in the same job.
const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));
const Steps = z.object({ jobs: z.record(z.string(), z.looseObject({ steps: z.array(z.looseObject({ name: z.string().optional(), run: z.string().optional() })).optional() })) });
const USES_APT = /\bapt(-get)?\s|--with-deps/;

/** For each step that uses apt, `workflow/job: step` and whether a drop step runs earlier in its job. */
function aptSteps(workflows: Record<string, string>): { where: string; guarded: boolean }[] {
  return Object.entries(workflows).flatMap(([file, text]) => Object.entries(Steps.parse(load(text)).jobs).flatMap(([job, entry]) => {
    const steps = entry.steps ?? [];
    const dropAt = steps.findIndex((each) => each.run?.trim() === DROP_RUN);
    return steps.flatMap((each, at) => (each.run !== undefined && each.run.trim() !== DROP_RUN && USES_APT.test(each.run)
      ? [{ where: `${file}/${job}: ${each.name ?? each.run}`, guarded: dropAt >= 0 && dropAt < at }] : []));
  }));
}

describe('the workflows', () => {
  const dir = join(root, '.github', 'workflows');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's own workflow directory
  const workflows = Object.fromEntries(readdirSync(dir).filter((name) => /\.ya?ml$/.test(name)).map((name) => [name, read(join(dir, name))]));

  it('drop the third-party sources before every step that runs apt or playwright install --with-deps', () => {
    const found = aptSteps(workflows);
    // The four browser installs this guard was added for; a new apt step joins the list and needs the drop step too.
    expect(found.map(({ where }) => where)).toEqual([
      'ci.yml/e2e: Install E2E browser', 'ci.yml/pages: Install E2E browser',
      'live-journey.yml/journey: Install E2E browser', 'ui-atlas.yml/atlas: Install E2E browser',
    ]);
    expect(found.filter(({ guarded }) => !guarded).map(({ where }) => where)).toEqual([]);
  });

  it('flags an install whose drop step was removed or moved after it (the mutation check)', () => {
    const job = (steps: string) => `jobs:\n  j:\n    steps:\n${steps}`;
    const drop = `      - name: Drop\n        run: ${DROP_RUN}\n`;
    const install = '      - name: Install\n        run: pnpm exec playwright install --with-deps chromium\n';
    expect(aptSteps({ 'w.yml': job(drop + install) })).toEqual([{ where: 'w.yml/j: Install', guarded: true }]);
    expect(aptSteps({ 'w.yml': job(install) })).toEqual([{ where: 'w.yml/j: Install', guarded: false }]);
    expect(aptSteps({ 'w.yml': job(install + drop) })).toEqual([{ where: 'w.yml/j: Install', guarded: false }]);
    expect(aptSteps({ 'w.yml': job('      - run: sudo apt-get update\n') })).toEqual([{ where: 'w.yml/j: sudo apt-get update', guarded: false }]);
  });
});
