/** The Android journey answers Wait only on an ANR dialog of a non-app process (#737); the app's own ANR still fails. */
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

const PACKAGE = 'com.daemonzero.app';

interface Decision {
  anr: string[];
  errors: string[];
  dismiss: string[] | null;
}

// `dumpsys window windows` lines in AOSP's WindowState.toString() form. Synthetic: no hosted run has captured this
// dump yet; AppNotRespondingDialog titles its window "Application Not Responding: <processName>".
function window(hash: string, title: string): string {
  return `  Window #${String(hash.length)} Window{${hash} u0 ${title}}:\n    mDisplayId=0 rootTaskId=1\n`;
}
const LAUNCHER = window('1a2b3c', 'com.android.launcher3/com.android.launcher3.uioverride.QuickstepLauncher');
const STATUS_BAR = window('4d5e6f', 'StatusBar');

function decide(dump: string): Decision {
  const output = execFileSync('python3', ['-I', 'scripts/android_system_anr.py', PACKAGE], {
    input: dump,
    timeout: 10_000,
    stdio: 'pipe',
  });
  return JSON.parse(output.toString()) as Decision;
}

it('answers Wait for the System UI and system_server dialogs seen on 9a0d9de and 2a6cbbf', () => {
  const systemUi = decide(LAUNCHER + window('7f8e9d', 'Application Not Responding: com.android.systemui') + STATUS_BAR);
  expect(systemUi.dismiss).toEqual(['com.android.systemui']);
  const system = decide(`${LAUNCHER}  mCurrentFocus=Window{a0b1c2 u0 Application Not Responding: system}\n`);
  expect(system.dismiss).toEqual(['system']);
  const both = decide(
    window('a1', 'Application Not Responding: system') + window('b2', 'Application Not Responding: com.google.android.gms.persistent'),
  );
  expect(both.dismiss).toEqual(['com.google.android.gms.persistent', 'system']);
});

it('never answers the app’s own ANR, alone or beside a system one', () => {
  expect(decide(window('c3', `Application Not Responding: ${PACKAGE}`)).dismiss).toBeNull();
  expect(decide(window('c4', `Application Not Responding: ${PACKAGE}:remote`)).dismiss).toBeNull();
  const mixed = decide(window('c5', 'Application Not Responding: system') + window('c6', `Application Not Responding: ${PACKAGE}`));
  expect(mixed.anr).toEqual([PACKAGE, 'system']);
  expect(mixed.dismiss).toBeNull();
});

it('never answers a crash dialog, or an ANR beside one', () => {
  const crash = decide(window('d7', 'Application Error: com.android.systemui'));
  expect(crash).toEqual({ anr: [], errors: ['com.android.systemui'], dismiss: null });
  const beside = decide(window('d8', 'Application Not Responding: system') + window('d9', `Application Error: ${PACKAGE}`));
  expect(beside.dismiss).toBeNull();
});

it('fails closed without an identified ANR window', () => {
  expect(decide('').dismiss).toBeNull();
  expect(decide(LAUNCHER + STATUS_BAR).dismiss).toBeNull();
  // A title that only quotes the phrase, a missing process name, or one with whitespace is not an ANR window.
  expect(decide(window('e1', 'Chrome - Application Not Responding: system docs')).dismiss).toBeNull();
  expect(decide('  Window{e2 u0 Application Not Responding: }\n').dismiss).toBeNull();
  expect(decide('  Window{e3 u0 Application Not Responding: com.android systemui}\n').dismiss).toBeNull();
});

it('requires the package argument', () => {
  expect(() => execFileSync('python3', ['-I', 'scripts/android_system_anr.py'], { input: '', stdio: 'pipe' })).toThrow();
});
