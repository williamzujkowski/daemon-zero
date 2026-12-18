/**
 * The shipped Android bundle must not carry package.json (#806). The sourced helper is run on fixture bundles, including
 * strings packed into neighbours the way Hermes packs its string table, and the CI lane is pinned to call it.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    const checked = at('android_check_bundle_manifest "$scratch/index.android.bundle" package.json >> "$ANDROID_EVIDENCE_DIR/bundled-js.txt"');
    expect([sourced, extracted, magic, checked]).toEqual([sourced, extracted, magic, checked].sort((a, b) => a - b));
    expect(lines.filter((each) => each.includes('android_check_bundle_manifest'))).toHaveLength(1);
  });
});
