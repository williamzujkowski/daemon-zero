/**
 * The real Android journey's ANR handling (#737) against a fake emulator, adb and clock: it answers Wait only for a
 * non-app ANR, at most three times, and never for the app's own ANR or any crash dialog, before launch or in a wait.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

interface Outcome {
  settle?: { settled: boolean; blocked?: string[] };
  result: string;
  taps: number[][];
  answered: string[][];
  evidence: string[];
}

function run(scenario: string): { settle: Outcome; wait: Outcome } {
  const output = execFileSync('python3', ['-I', 'tests/fixtures/android-journey/harness.py', scenario], {
    timeout: 20_000,
    stdio: 'pipe',
  }).toString().trim().split('\n');
  return JSON.parse(output.at(-1) ?? '{}') as { settle: Outcome; wait: Outcome };
}

const TIMED_OUT = "Timed out waiting for 'BOOT SEQUENCE'";
const WAIT_BUTTON = [540, 1395];

it('answers a one-off System UI ANR once, keeps its evidence, and the journey goes on', () => {
  const { settle, wait } = run('system-once');
  for (const entry of [settle, wait]) {
    expect(entry.result).toBe('matched');
    expect(entry.taps).toEqual([WAIT_BUTTON]);
    expect(entry.answered).toEqual([['com.android.systemui']]);
    expect(entry.evidence).toEqual(['system-anr-1-windows.log', 'system-anr-1.png', 'system-anr-1.xml']);
  }
  expect(settle.settle?.settled).toBe(true);
});

it('taps only the system dialog\'s Wait button, never an app node that carries its resource id (#740, WW2 N1)', () => {
  // The decoy comes first in the hierarchy at [0,0][100,100]; a lookup without the `android` package filter taps [50, 50].
  const { settle, wait } = run('system-under-app-decoy');
  for (const entry of [settle, wait]) {
    expect(entry.result).toBe('matched');
    expect(entry.taps).toEqual([WAIT_BUTTON]);
    expect(entry.answered).toEqual([['com.android.systemui']]);
  }
});

it('fails after exactly three answers when a system dialog keeps returning', () => {
  const { settle, wait } = run('system-returning');
  for (const entry of [settle, wait]) {
    expect(entry.result).toBe("System ANR dialog kept returning after 3 Wait answers: ['system']");
    expect(entry.taps).toHaveLength(3);
  }
});

it.each(['app', 'app-sub', 'app-crash', 'system-beside-crash', 'unidentified'])(
  'never answers %s: no tap, and BOOT SEQUENCE times out before launch and in a wait',
  (scenario) => {
    const { settle, wait } = run(scenario);
    for (const entry of [settle, wait]) {
      expect(entry.result).toBe(TIMED_OUT);
      expect(entry.taps).toEqual([]);
      expect(entry.answered).toEqual([]);
    }
    // Before launch the settle step stops at the dialog and names it rather than polling on.
    if (scenario !== 'unidentified') expect(settle.settle).toMatchObject({ settled: false, blocked: expect.any(Array) });
  },
);

it('settles and launches without a tap when no dialog is up', () => {
  const { settle, wait } = run('clean');
  expect(settle.settle).toEqual({ settled: true, seconds: 2 });
  expect([settle.result, wait.result, settle.taps.length, wait.taps.length]).toEqual(['matched', 'matched', 0, 0]);
});

it('runs the plugin-portal retry with --refresh-dependencies, after the back-off', () => {
  const lane = readFileSync('scripts/android-release-ci.sh', 'utf8');
  const builds = lane.match(/^.*build_release \|\| build_status=\$\?$/gm) ?? [];
  expect(builds.map((line) => line.trim())).toEqual([
    'build_release || build_status=$?',
    'DAEMON_ANDROID_GRADLE_REFRESH=1 build_release || build_status=$?',
  ]);
  const retry = lane.indexOf('DAEMON_ANDROID_GRADLE_REFRESH=1 build_release');
  expect(lane.lastIndexOf('android_plugin_portal_wait "$scratch/build.private.log"', retry)).toBeGreaterThan(
    lane.lastIndexOf('android_plugin_portal_flake "$scratch/build.private.log"', retry),
  );
});
