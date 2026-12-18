/**
 * The APK must carry the versionCode and versionName that app.json holds (#753). The sourced helper
 * is run on fixture badging text, and both release scripts are pinned to call it after the build.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/* eslint-disable security/detect-non-literal-fs-filename -- fixtures under this spec's own mkdtemp directory */

const HELPER = 'scripts/android-apk-version.sh';
const dir = mkdtempSync(join(tmpdir(), 'daemon-apk-version-'));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

// The shape of `aapt2 dump badging` (build-tools 37): `package:` first, and later lines that also mention versions.
const packageLine = (code: string, name: string) =>
  `package: name='com.daemonzero.app' versionCode='${code}' versionName='${name}' platformBuildVersionName='16' platformBuildVersionCode='36' compileSdkVersion='36' compileSdkVersionCodename='16'`;
const badging = (...first: string[]) => [...first, "minSdkVersion:'24'", "targetSdkVersion:'36'",
  "application-label:'DAEMON // 0'", "uses-permission: name='android.permission.VIBRATE'", "native-code: 'x86_64'"].join('\n') + '\n';
const appJson = (android: Record<string, unknown>, version = '0.2.0-rc.1') =>
  JSON.stringify({ expo: { version, android: { package: 'com.daemonzero.app', ...android } } });

// Absolute, so the run without jq can empty PATH and still start bash.
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
let counter = 0;
function check(badgingText: string, appText: string, path = process.env.PATH ?? '') {
  counter += 1;
  const badgingFile = join(dir, `badging-${String(counter)}.txt`);
  const appFile = join(dir, `app-${String(counter)}.json`);
  writeFileSync(badgingFile, badgingText);
  writeFileSync(appFile, appText);
  const result = spawnSync(BASH, ['-c', `source ${HELPER}; android_check_apk_version "$1" "$2"`, 'check', badgingFile, appFile], {
    encoding: 'utf8', timeout: 10_000, env: { NODE_ENV: 'test', PATH: path },
  });
  return { status: result.status, out: result.stdout + result.stderr };
}

describe('android_check_apk_version', () => {
  it('passes when the package line carries app.json\'s code and version, and says so', () => {
    const result = check(badging(packageLine('3', '0.2.0-rc.1')), appJson({ versionCode: 3 }));
    expect(result).toEqual({ status: 0, out: 'APK version matches app.json: versionCode=3 versionName=0.2.0-rc.1\n' });
  });

  it.each([
    ['a wrong code', packageLine('2', '0.2.0-rc.1'), 'versionCode'],
    ['a code that only starts with the expected one', packageLine('30', '0.2.0-rc.1'), 'versionCode'],
    ['a wrong versionName', packageLine('3', '0.2.0'), 'versionName'],
    ['a versionName that only starts with the expected one', packageLine('3', '0.2.0-rc.10'), 'versionName'],
  ])('fails on %s', (_label, line, field) => {
    const result = check(badging(line), appJson({ versionCode: 3 }));
    expect(result.status).not.toBe(0);
    expect(result.out).toContain(`${field} mismatch`);
  });

  it('expects android.version over version, as Expo writes versionName', () => {
    const app = appJson({ versionCode: 3, version: '9.9.9' });
    expect(check(badging(packageLine('3', '9.9.9')), app).status).toBe(0);
    expect(check(badging(packageLine('3', '0.2.0-rc.1')), app).out).toContain('versionName mismatch');
  });

  it('reads only the package: line, never a later line that mentions a version', () => {
    const text = `${packageLine('2', '0.2.0-rc.1')}\nsdkVersion:'24' versionCode='3'\n`;
    expect(check(badging(text.trimEnd()), appJson({ versionCode: 3 })).out).toContain('versionCode mismatch');
  });

  // #803 N1: only a line that starts with `package: ` counts; one that merely contains it is not a second package line.
  it('counts only a line that starts with package:, not one that contains it', () => {
    const contains = "xpackage: name='com.other.app' versionCode='3' versionName='0.2.0-rc.1'";
    const result = check(badging(packageLine('3', '0.2.0-rc.1'), contains), appJson({ versionCode: 3 }));
    expect(result).toEqual({ status: 0, out: 'APK version matches app.json: versionCode=3 versionName=0.2.0-rc.1\n' });
  });

  // #818 (testing N3): the prefix is `package: ` with its space; a line that starts `package:` without it is not counted.
  it('counts only package: followed by a space, not a line that starts package: without it', () => {
    const glued = "package:name='com.other.app' versionCode='2' versionName='9.9.9'";
    const result = check(badging(packageLine('3', '0.2.0-rc.1'), glued), appJson({ versionCode: 3 }));
    expect(result).toEqual({ status: 0, out: 'APK version matches app.json: versionCode=3 versionName=0.2.0-rc.1\n' });
  });

  // #803 N2: the fields are matched with their leading space, so a key that only ends in versionCode or versionName
  // (bash `=~` takes the leftmost match) is never read in their place.
  it('reads versionCode and versionName as whole keys, not as the end of a longer key', () => {
    const line = packageLine('3', '0.2.0-rc.1').replace(" versionCode=", " xversionCode='2' xversionName='9.9.9' versionCode=");
    const result = check(badging(line), appJson({ versionCode: 3 }));
    expect(result).toEqual({ status: 0, out: 'APK version matches app.json: versionCode=3 versionName=0.2.0-rc.1\n' });
  });

  it.each([
    ['no package: line', badging()],
    ['two package: lines', badging(packageLine('3', '0.2.0-rc.1'), packageLine('3', '0.2.0-rc.1'))],
    ['a package: line without a versionCode', badging("package: name='com.daemonzero.app' versionName='0.2.0-rc.1'")],
  ])('fails on %s', (_label, text) => {
    const result = check(text, appJson({ versionCode: 3 }));
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/package: line|versionCode/);
  });

  it('fails, saying why, when app.json has no versionCode or jq is missing', () => {
    const missing = check(badging(packageLine('1', '0.2.0-rc.1')), appJson({}));
    expect(missing.status).not.toBe(0);
    expect(missing.out).toContain('expo.android.versionCode');
    const noJq = check(badging(packageLine('3', '0.2.0-rc.1')), appJson({ versionCode: 3 }), join(dir, 'no-tools'));
    expect(noJq.status).not.toBe(0);
    expect(noJq.out).toContain('jq is required');
  });
});

describe('android_find_aapt2', () => {
  function find(versions: string[]) {
    const sdk = mkdtempSync(join(dir, 'sdk-'));
    for (const version of versions) {
      mkdirSync(join(sdk, 'build-tools', version), { recursive: true });
      writeFileSync(join(sdk, 'build-tools', version, 'aapt2'), '#!/bin/sh\n');
      chmodSync(join(sdk, 'build-tools', version, 'aapt2'), 0o755);
    }
    const result = spawnSync('bash', ['-c', `source ${HELPER}; android_find_aapt2 "$1"`, 'find', sdk], { encoding: 'utf8', timeout: 10_000 });
    return { status: result.status, out: result.stdout.replace(sdk + '/', ''), err: result.stderr };
  }

  it('prefers the pinned 37.0.0, else the newest by version order, and fails when there is none', () => {
    expect(find(['36.1.0', '37.0.0', '38.0.0']).out).toBe('build-tools/37.0.0/aapt2\n');
    expect(find(['9.0.0', '36.1.0', '10.0.0']).out).toBe('build-tools/36.1.0/aapt2\n');
    const none = find([]);
    expect(none.status).not.toBe(0);
    expect(none.err).toContain('aapt2');
  });
});

/** Index of the one line equal to `line`; fails when it is missing or repeated. */
function at(lines: readonly string[], line: string): number {
  const found = lines.flatMap((each, index) => (each === line ? [index] : []));
  expect(found, line).toHaveLength(1);
  return found[0] ?? -1;
}

describe('the release scripts check the APK they built', () => {
  it('the CI lane checks the final APK after the build, its retry and the badging dump', () => {
    const lines = readFileSync('scripts/android-release-ci.sh', 'utf8').split('\n');
    const sourced = at(lines, 'source scripts/android-apk-version.sh');
    const retry = at(lines, '  DAEMON_ANDROID_GRADLE_REFRESH=1 build_release || build_status=$?');
    const exitOnFailure = at(lines, 'if (( build_status != 0 )); then exit "$build_status"; fi');
    const dump = at(lines, '"$ANDROID_HOME/$build_tools/aapt2" dump badging "$apk" > "$ANDROID_EVIDENCE_DIR/apk-badging.txt"');
    const checked = at(lines, 'android_check_apk_version "$ANDROID_EVIDENCE_DIR/apk-badging.txt" app.json | tee "$ANDROID_EVIDENCE_DIR/apk-version.txt"');
    expect([sourced, retry, exitOnFailure, dump, checked]).toEqual([sourced, retry, exitOnFailure, dump, checked].sort((a, b) => a - b));
    expect(lines.filter((each) => each.includes('android_check_apk_version'))).toHaveLength(1);
  });

  it('the local release build checks its own APK after Gradle, keeping its one EXIT trap', () => {
    const text = readFileSync('scripts/build-android-release.sh', 'utf8');
    const lines = text.split('\n');
    const sourced = at(lines, 'source scripts/android-apk-version.sh');
    const gradle = lines.findIndex((each) => each.startsWith('./gradlew '));
    const aapt2 = at(lines, 'aapt2="$(android_find_aapt2 "$ANDROID_HOME")"');
    const dump = at(lines, '"$aapt2" dump badging app/build/outputs/apk/release/app-release.apk > app/build/apk-badging.txt');
    const checked = at(lines, 'android_check_apk_version app/build/apk-badging.txt ../app.json');
    expect(gradle).toBeGreaterThan(sourced);
    expect([sourced, gradle, aapt2, dump, checked]).toEqual([sourced, gradle, aapt2, dump, checked].sort((a, b) => a - b));
    expect(lines.slice(checked + 1).filter((each) => each.trim() !== '')).toEqual([]);
    // A second EXIT trap would replace the one that restores package.json after prebuild (#753 C1).
    expect(text.match(/\btrap\b.*\bEXIT\b/g)).toHaveLength(1);
  });
});
