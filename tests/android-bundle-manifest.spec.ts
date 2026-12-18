/**
 * The shipped Android bundle must not carry package.json (#806). The sourced helper is run on fixture bundles, including
 * strings packed into neighbours the way Hermes packs its string table, and the CI lane is pinned to call it.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import pkg from '../package.json';

/* eslint-disable security/detect-non-literal-fs-filename -- fixtures under this spec's own mkdtemp directory */

const HELPER = 'scripts/android-bundle-manifest.sh';
const dir = mkdtempSync(join(tmpdir(), 'daemon-bundle-manifest-'));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

// Absolute, so the run without jq can empty PATH and still start bash.
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
let counter = 0;
function run(call: string, files: Record<string, string | Uint8Array>, path = process.env.PATH ?? '') {
  counter += 1;
  const paths = Object.entries(files).map(([name, content]) => {
    const file = join(dir, `${String(counter)}-${name}`);
    writeFileSync(file, content);
    return file;
  });
  const result = spawnSync(BASH, ['-c', `source ${HELPER}; ${call} "$@"`, 'check', ...paths], {
    encoding: 'utf8', timeout: 10_000, env: { NODE_ENV: 'test', PATH: path },
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const manifest = readFileSync('package.json');
const check = (bundle: string | Uint8Array, packageJson: string | Uint8Array = manifest) =>
  run('android_check_bundle_manifest', { 'index.android.bundle': bundle, 'package.json': packageJson });
// Hermes bytecode magic, then a string table: NUL bytes and binary around the text, as in a real .hbc.
const hbc = (strings: string) => Buffer.concat([Buffer.from('c61fbc03c103191f00ff', 'hex'), Buffer.from(strings), Buffer.from([0, 1, 2])]);
const commands = [...new Set(Object.values(pkg.scripts).flatMap((value) => value.match(/\btsx scripts\/[\w.-]+\.ts\b/g) ?? []))];

describe('android_manifest_markers', () => {
  it('derives the packageManager value and each distinct script command from package.json', () => {
    const { status, out } = run('android_manifest_markers', { 'package.json': manifest });
    expect(status).toBe(0);
    expect(out.trim().split('\n')).toEqual([pkg.packageManager, ...[...commands].sort()]);
    expect(pkg.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
    expect(commands.length).toBeGreaterThan(5);
  });

  it('fails without a packageManager pin, on unreadable JSON and without jq', () => {
    expect(run('android_manifest_markers', { 'package.json': '{"scripts":{"a":"tsx scripts/a.ts"}}' }).status).toBe(1);
    expect(run('android_manifest_markers', { 'package.json': '{' }).status).toBe(1);
    const noJq = run('android_manifest_markers', { 'package.json': manifest }, '');
    expect(noJq.status).toBe(1);
    expect(noJq.err).toContain('jq is required');
  });
});

describe('android_check_bundle_manifest', () => {
  it('passes a bundle that carries none of the markers', () => {
    const { status, out } = check(hbc('Help\0EXECUTE\0tsx scripts/\0pnpm@\0scripts/run-sim.ts'));
    expect(status).toBe(0);
    expect(out).toBe(`No package.json marker in ${join(dir, `${String(counter)}-index.android.bundle`)} (${String(commands.length + 1)} markers checked)\n`);
  });

  // The #805 review compiled a planted leak with hermesc: bounded markers missed, because the commands sat inside
  // neighbouring strings (`traitsx scripts/run-sim.tspeaking`). Fixed-string markers still match there.
  it('finds the packageManager value and commands packed into neighbouring strings', () => {
    const [first = '', second = ''] = commands;
    const { status, err } = check(hbc(`x${pkg.packageManager}y\0trai${first}peaking\0${second}napshot`));
    expect(status).toBe(1);
    expect(err).toContain('carries package.json strings');
    expect(err.trim().split('\n').slice(1)).toEqual([pkg.packageManager, first, second].sort());
  });

  it('finds a verbatim package.json in a plain JS bundle', () => {
    const { status, err } = check(`__d(function(){module.exports=${manifest.toString()}});`);
    expect(status).toBe(1);
    expect(err.trim().split('\n')).toHaveLength(commands.length + 2);
  });

  it('fails on a missing or empty bundle and on a package.json without markers', () => {
    expect(check('').status).toBe(1);
    expect(run('android_check_bundle_manifest', { 'package.json': manifest }).status).toBe(1);
    expect(check(hbc('Help'), '{"name":"x"}').status).toBe(1);
  });

  it('fails when grep itself fails, rather than reading the error as no match', () => {
    const packageJson = join(dir, 'grep-error-package.json');
    writeFileSync(packageJson, manifest);
    const result = spawnSync(BASH, ['-c', `source ${HELPER}; android_check_bundle_manifest "$1" "$2"`, 'check', dir, packageJson], {
      encoding: 'utf8', timeout: 10_000, env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '' },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('grep failed');
  });
});

describe('the CI lane checks the bundle it extracted from the APK', () => {
  it('sources the helper and runs it once, after the Hermes magic-byte check', () => {
    const lines = readFileSync('scripts/android-release-ci.sh', 'utf8').split('\n');
    const at = (line: string) => {
      const found = lines.flatMap((each, index) => (each === line ? [index] : []));
      expect(found, line).toHaveLength(1);
      return found[0] ?? -1;
    };
    const sourced = at('source scripts/android-bundle-manifest.sh');
    const extracted = at('unzip -p "$apk" assets/index.android.bundle > "$scratch/index.android.bundle"');
    const magic = lines.findIndex((each) => each.includes('"Expected Hermes bytecode"'));
    const checked = at('bundle_result="$(android_check_bundle_manifest "$scratch/index.android.bundle" package.json 2>&1)" || bundle_status=$?');
    // Pass or fail, the line reaches the job log (tee), the evidence file and the step summary before the lane fails.
    const logged = at('printf \'%s\\n\' "$bundle_result" | tee -a "$ANDROID_EVIDENCE_DIR/bundled-js.txt"');
    const summary = lines.findIndex((each) => each.includes('"$bundle_result" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"'));
    const failed = at('if (( bundle_status != 0 )); then exit 1; fi');
    const order = [sourced, extracted, magic, checked, logged, summary, failed];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(summary).toBeGreaterThan(0);
    expect(lines.filter((each) => each.includes('android_check_bundle_manifest'))).toHaveLength(1);
  });

  // The lane's own lines from `bundle_status=0` through the exit line the test above pins, found by content rather than
  // a fixed length, so a line added to the block is run too and cannot push the exit out of the slice (#806).
  function laneBlock(lines: readonly string[]) {
    const start = lines.indexOf('bundle_status=0');
    const end = lines.indexOf('if (( bundle_status != 0 )); then exit 1; fi');
    expect(start, 'bundle_status=0').toBeGreaterThanOrEqual(0);
    expect(end, 'the exit line follows bundle_status=0').toBeGreaterThan(start);
    return lines.slice(start, end + 1).join('\n');
  }

  it('slices the block from bundle_status=0 through the exit, whatever its length', () => {
    const exit = 'if (( bundle_status != 0 )); then exit 1; fi';
    expect(laneBlock(['x', 'bundle_status=0', 'a', 'b', 'c', 'd', 'e', exit, 'y'])).toBe(['bundle_status=0', 'a', 'b', 'c', 'd', 'e', exit].join('\n'));
    expect(() => laneBlock(['bundle_status=0', 'a'])).toThrow();
    expect(() => laneBlock([exit, 'bundle_status=0'])).toThrow();
  });

  // Runs the lane's block on a bundle, with the evidence and summary in dir.
  function lane(bundle: Uint8Array, name: string) {
    const block = laneBlock(readFileSync('scripts/android-release-ci.sh', 'utf8').split('\n'));
    const scratch = join(dir, name);
    const summary = join(scratch, 'summary.md');
    mkdirSync(join(scratch, 'evidence'), { recursive: true });
    writeFileSync(join(scratch, 'index.android.bundle'), bundle);
    const script = `set -euo pipefail; source ${HELPER}; scratch=${scratch}; ANDROID_EVIDENCE_DIR=${scratch}/evidence
      GITHUB_STEP_SUMMARY=${summary}\n${block}\necho after-check`;
    const result = spawnSync(BASH, ['-c', script], { encoding: 'utf8', timeout: 10_000, env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '' } });
    return { ...result, evidence: readFileSync(join(scratch, 'evidence', 'bundled-js.txt'), 'utf8'), summary: readFileSync(summary, 'utf8') };
  }

  it('prints a passing result to the job log, the evidence file and the step summary, and carries on', () => {
    const result = lane(hbc('Help\0EXECUTE'), 'lane-pass');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^No package\.json marker in .* \(\d+ markers checked\)\nafter-check\n$/);
    expect(result.evidence).toContain('No package.json marker');
    expect(result.summary).toContain('### Hermes bundle: package.json markers');
    expect(result.summary).toContain('No package.json marker');
  });

  it('prints a failing result to the job log, the evidence file and the step summary, then exits 1', () => {
    const result = lane(hbc(`x${pkg.packageManager}`), 'lane-fail');
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(`carries package.json strings:\n${pkg.packageManager}`);
    expect(result.stdout).not.toContain('after-check');
    expect(result.evidence).toContain(pkg.packageManager);
    expect(result.summary).toContain(pkg.packageManager);
  });
});
