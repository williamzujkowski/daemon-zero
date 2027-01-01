/**
 * The Android lane's androidx.core report (#809, #847 reviews): the version is read exactly from Gradle's
 * dependencyInsight, pre-release suffix included, the lane fails when it differs from the RELEASE.md pin, and the
 * report run stays read-only (offline, without the signing init script).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'impl809-androidx-'));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const ROW = (version: string) => '| `${applicationId}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | `androidx.core` ' + version +
  ' (manifest inside the AAR) | A signature-level permission |\n';
const REPORT = (version: string) => `> Task :app:dependencyInsight\nandroidx.core:core:${version}\n  Variant release:\n\n` +
  `androidx.core:core:${version}\n+--- androidx.core:core-ktx:${version}\n\nandroidx.core:core:1.13.0 -> ${version}\n`;

/** Runs one helper of scripts/android-androidx-core.sh on fixture files; returns its status and output. */
function helper(name: string, report: string, release: string): { status: number | null; out: string; err: string } {
  const reportFile = join(dir, 'report.txt');
  const releaseFile = join(dir, 'RELEASE.md');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixtures in this spec's own mkdtemp directory
  writeFileSync(reportFile, report);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixtures in this spec's own mkdtemp directory
  writeFileSync(releaseFile, release);
  // Each helper takes its own files: the report, the RELEASE.md, or both for the check.
  const files = name.endsWith('_pinned') ? [releaseFile] : name.endsWith('_resolved') ? [reportFile] : [reportFile, releaseFile];
  const run = spawnSync('bash', ['-c', 'set -euo pipefail; source scripts/android-androidx-core.sh; "$@"', 'lane', name, ...files],
    { encoding: 'utf8', timeout: 10_000 });
  return { status: run.status, out: run.stdout.trim(), err: run.stderr.trim() };
}

describe('reading the versions', () => {
  it('keeps a pre-release suffix of the resolved version', () => {
    expect(helper('android_androidx_core_resolved', REPORT('1.18.0-alpha01'), '').out).toBe('1.18.0-alpha01');
    expect(helper('android_androidx_core_resolved', REPORT('1.17.0'), '').out).toBe('1.17.0');
  });

  it('reads the pin from the RELEASE.md permission row, and the real file has one', () => {
    expect(helper('android_androidx_core_pinned', '', '# x\n' + ROW('1.17.0') + 'tail\n').out).toBe('1.17.0');
    const real = helper('android_androidx_core_pinned', '', readFileSync('docs/RELEASE.md', 'utf8'));
    expect(real.status).toBe(0);
    expect(real.out).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe('the lane check', () => {
  it('passes and prints the version when the resolved version is the pin', () => {
    const run = helper('android_androidx_core_check', REPORT('1.17.0'), ROW('1.17.0'));
    expect(run.status).toBe(0);
    expect(run.out).toBe('1.17.0');
  });

  it('fails when Gradle resolved another version than RELEASE.md pins', () => {
    const run = helper('android_androidx_core_check', REPORT('1.18.0'), ROW('1.17.0'));
    expect(run.status).not.toBe(0);
    expect(run.err).toContain('resolved androidx.core 1.18.0, RELEASE.md pins 1.17.0');
    expect(helper('android_androidx_core_check', REPORT('1.17.0-rc01'), ROW('1.17.0')).status).not.toBe(0);
  });

  it('fails when the report or the pin is missing', () => {
    expect(helper('android_androidx_core_check', 'BUILD FAILED\n', ROW('1.17.0')).status).not.toBe(0);
    expect(helper('android_androidx_core_check', REPORT('1.17.0'), '# no row\n').status).not.toBe(0);
  });

  it('is what the lane calls, on the report the build wrote', () => {
    const lane = readFileSync('scripts/android-release-ci.sh', 'utf8');
    expect(lane).toContain('source scripts/android-androidx-core.sh');
    expect(lane).toMatch(/^androidx_core="\$\(android_androidx_core_check "\$ANDROID_EVIDENCE_DIR\/androidx-core\.log" docs\/RELEASE\.md\)"$/m);
  });
});

it('runs the report offline and without the signing init script (read-only)', () => {
  const script = readFileSync('scripts/build-android-release.sh', 'utf8');
  // The report is one command over continuation lines: join them, then find the one that runs dependencyInsight.
  const commands = script.replace(/\\\n\s*/g, ' ').split('\n').filter((line) => line.includes('dependencyInsight'));
  expect(commands).toHaveLength(1);
  const command = commands[0] ?? '';
  expect(command).toMatch(/^\.\/gradlew --no-daemon --offline /);
  expect(command).not.toContain('android-signing.gradle');
  expect(command).toContain(':app:dependencyInsight --configuration releaseRuntimeClasspath --dependency androidx.core:core');
  expect(command).toMatch(/> app\/build\/androidx-core\.txt$/);
});
