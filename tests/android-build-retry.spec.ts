/** The Android release lane retries Gradle only for the known plugin-portal failure (#669). */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';

// Redacted build.log from hosted run 49566192713 (1073322). Runs 49471496087 (22e283c) and 49429207997 (c7c8ae4)
// logged the same text apart from the build time and a Makefile line number.
const portalLog = readFileSync('tests/fixtures/android-build/plugin-portal-1073322.txt', 'utf8');
const scratch = mkdtempSync(join(tmpdir(), 'android-build-retry-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function matches(log: string): boolean {
  const path = join(scratch, 'build.log');
  writeFileSync(path, log);
  try {
    execFileSync('bash', ['-c', 'set -euo pipefail\nsource scripts/android-build-retry.sh\nandroid_plugin_portal_flake "$1"', '_', path], {
      timeout: 10_000,
      stdio: 'pipe',
    });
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
