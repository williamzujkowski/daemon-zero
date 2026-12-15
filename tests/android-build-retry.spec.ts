/** The Android release lane retries Gradle only for the known plugin-portal failure (#669). */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Redacted build.log from hosted run 49566192713 (1073322). Runs 49471496087 (22e283c), 49429207997 (c7c8ae4) and
// 49112123697 (cb2447b) logged the same text apart from the build time and a Makefile line number.
const portalLog = readFileSync('tests/fixtures/android-build/plugin-portal-1073322.txt', 'utf8');

// The log goes through stdin into a private temporary file, as the release script passes a file path.
const MATCH = [
  'set -euo pipefail',
  'source scripts/android-build-retry.sh',
  'log=$(mktemp)',
  "trap 'rm -f \"$log\"' EXIT",
  'cat > "$log"',
  'android_plugin_portal_flake "$log"',
].join('\n');

function matches(log: string): boolean {
  try {
    execFileSync('bash', ['-c', MATCH], { input: log, timeout: 10_000, stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function replaced(from: string, to: string): string {
  expect(portalLog).toContain(from);
  return portalLog.replace(from, to);
}

it('matches the logged foojay-resolver-convention plugin-portal failure', () => {
  expect(matches(portalLog)).toBe(true);
  expect(matches(replaced('BUILD FAILED in 20s', 'BUILD FAILED in 1m 3s'))).toBe(true);
  expect(matches(replaced("version: '1.0.0']", "version: '1.0.1']"))).toBe(true);
});

it('does not match a successful build or a missing log', () => {
  expect(matches(replaced('BUILD FAILED in 20s', 'BUILD SUCCESSFUL in 7m 8s'))).toBe(false);
  expect(matches('> Task :app:assembleRelease\n\nBUILD SUCCESSFUL in 7m 8s\n350 actionable tasks: 350 executed\n')).toBe(false);
  expect(() => execFileSync('bash', ['-c', 'source scripts/android-build-retry.sh\nandroid_plugin_portal_flake /nonexistent/build.log'], { stdio: 'pipe' })).toThrow();
});

it('does not match any other Gradle failure', () => {
  const compile = [
    'FAILURE: Build failed with an exception.',
    '',
    '* What went wrong:',
    "Execution failed for task ':app:compileReleaseKotlin'.",
    '> Compilation error. See log for more details',
    '',
    'BUILD FAILED in 4m 2s',
  ].join('\n');
  expect(matches(compile)).toBe(false);
  // Another plugin that the portal did not serve is a different failure and is not retried.
  expect(matches(portalLog.replaceAll('org.gradle.toolchains.foojay-resolver-convention', 'com.facebook.react.settings'))).toBe(false);
  // The same plugin missing from the configured repositories for a reason other than resolution.
  expect(matches(replaced('(could not resolve plugin artifact', '(no plugin found'))).toBe(false);
});

it('does not match when a second failure is reported beside the plugin-portal one', () => {
  const second = '\n* What went wrong:\nExecution failed for task \':app:mergeReleaseResources\'.\n';
  expect(matches(replaced('\n* Try:', `${second}\n* Try:`))).toBe(false);
});

it('does not match the plugin text quoted inside another line', () => {
  const quoted = replaced(
    "Plugin [id: 'org.gradle.toolchains.foojay-resolver-convention'",
    "> Plugin [id: 'org.gradle.toolchains.foojay-resolver-convention'",
  );
  expect(matches(quoted)).toBe(false);
});

// The back-off before the retry (#737). curl and sleep are stubs on PATH; each probe's status comes from a list.
function backOff(statuses: string[], log: string): { metadata: string; probes: string[]; sleeps: number } {
  const script = [
    'set -euo pipefail',
    'source scripts/android-build-retry.sh',
    'dir=$(mktemp -d)',
    "trap 'rm -rf \"$dir\"' EXIT",
    'mkdir "$dir/bin"',
    'cat > "$dir/log"',
    'printf "%s\\n" $STATUSES > "$dir/statuses"',
    'printf \'#!/usr/bin/env bash\\necho >> "%s/sleeps"\\n\' "$dir" > "$dir/bin/sleep"',
    'printf \'#!/usr/bin/env bash\\nprintf "%%s\\\\n" "${@: -1}" >> "%s/urls"\\nhead -n 1 "%s/statuses"\\nsed -i 1d "%s/statuses"\\n\' "$dir" "$dir" "$dir" > "$dir/bin/curl"',
    'chmod +x "$dir/bin/sleep" "$dir/bin/curl"',
    'PATH="$dir/bin:$PATH" android_plugin_portal_wait "$dir/log" "$dir/metadata"',
    'printf "%s\\n" "---" ; cat "$dir/metadata"; printf "%s\\n" "---"; cat "$dir/urls" 2>/dev/null || :; printf "%s\\n" "---"; wc -l < "$dir/sleeps"',
  ].join('\n');
  const output = execFileSync('bash', ['-c', script], {
    input: log,
    timeout: 10_000,
    stdio: 'pipe',
    env: { ...process.env, STATUSES: statuses.join(' ') },
  }).toString();
  const [, metadata = '', urls = '', sleeps = '0'] = output.split('---\n');
  return { metadata, probes: urls.split('\n').filter(Boolean), sleeps: Number(sleeps.trim()) };
}

const MARKER = 'org.gradle.toolchains.foojay-resolver-convention.gradle.plugin';

it('backs off until the portal serves the plugin marker, then stops probing', () => {
  const result = backOff(['503', '000', '200', '200'], portalLog);
  expect(result.metadata).toBe('plugin_portal_probe_1=503\nplugin_portal_probe_2=000\nplugin_portal_probe_3=200\n');
  expect(result.sleeps).toBe(3);
  expect(result.probes).toEqual(Array(3).fill(
    `https://plugins.gradle.org/m2/org/gradle/toolchains/foojay-resolver-convention/${MARKER}/1.0.0/${MARKER}-1.0.0.pom`,
  ));
});

it('gives up probing after six attempts and still lets the retry run', () => {
  const result = backOff(Array<string>(8).fill('404'), portalLog);
  expect(result.metadata.trim().split('\n')).toHaveLength(6);
  expect(result.sleeps).toBe(6);
});

it('probes nothing when the log names no plugin version, after the same first wait', () => {
  const result = backOff(['200'], 'BUILD FAILED in 3s\n');
  expect(result.metadata).toBe('plugin_portal_probe=no-version\n');
  expect(result.probes).toEqual([]);
  expect(result.sleeps).toBe(1);
});

// build-android-release.sh up to Gradle, with expo prebuild and the wrapper as stubs in a scratch copy.
function gradleArgs(refresh: string | undefined): string {
  const script = [
    'set -euo pipefail',
    'dir=$(mktemp -d)',
    "trap 'rm -rf \"$dir\"' EXIT",
    'mkdir -p "$dir/repo/scripts" "$dir/bin"',
    'cp scripts/build-android-release.sh "$dir/repo/scripts/"',
    'echo "{}" > "$dir/repo/package.json"',
    ': > "$dir/key.p12"',
    // The prebuild stub generates an android/ project whose gradlew prints its arguments.
    'printf \'#!/usr/bin/env bash\\nmkdir -p android\\nprintf "#!/usr/bin/env bash\\\\necho \\\\"\\\\$*\\\\"\\\\n" > android/gradlew\\nchmod +x android/gradlew\\n\' > "$dir/bin/pnpm"',
    'chmod +x "$dir/bin/pnpm"',
    'PATH="$dir/bin:$PATH" ANDROID_HOME=/nonexistent DAEMON_ANDROID_KEYSTORE="$dir/key.p12" DAEMON_ANDROID_STORE_PASSWORD=x \\',
    '  DAEMON_ANDROID_KEY_ALIAS=x DAEMON_ANDROID_KEY_PASSWORD=x DAEMON_ANDROID_EMULATOR_APK_ONLY=1 \\',
    '  bash "$dir/repo/scripts/build-android-release.sh" | tail -n 1',
  ].join('\n');
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.DAEMON_ANDROID_GRADLE_REFRESH;
  delete env.DAEMON_ANDROID_GRADLE_SHA256;
  if (refresh !== undefined) env.DAEMON_ANDROID_GRADLE_REFRESH = refresh;
  return execFileSync('bash', ['-c', script], { timeout: 10_000, stdio: 'pipe', env }).toString().trim();
}

it('passes --refresh-dependencies to Gradle only on the plugin-portal retry', () => {
  const base = '--no-daemon --max-workers=2 -I ../scripts/android-signing.gradle';
  expect(gradleArgs(undefined)).toBe(`${base} -PreactNativeArchitectures=x86_64 :app:assembleRelease`);
  expect(gradleArgs('0')).toBe(`${base} -PreactNativeArchitectures=x86_64 :app:assembleRelease`);
  expect(gradleArgs('1')).toBe(`${base} --refresh-dependencies -PreactNativeArchitectures=x86_64 :app:assembleRelease`);
});
