/** The Android lane's download-cache helpers (#669): the wrapper zip kept checked, and the trim before a save. */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const VERSION = '9.4.1';
const URL = `https://services.gradle.org/distributions/gradle-${VERSION}-bin.zip`;
// A stand-in distribution: the stub curl writes these bytes, so its SHA-256 is the pin these tests pass.
const BODY = 'not really gradle\n';
const SHA = createHash('sha256').update(BODY).digest('hex');

/**
 * Runs `call` with the helpers sourced, HOME and GRADLE_USER_HOME in a scratch directory and a stub curl on PATH that
 * records its URL and writes $CURL_BODY to its -o file. Prints the call's output, then the stub's URLs and the tree.
 */
function run(call: string, env: Record<string, string> = {}) {
  const script = [
    'set -euo pipefail',
    'source scripts/android-gradle-cache.sh',
    'dir=$(mktemp -d)',
    "trap 'rm -rf \"$dir\"' EXIT",
    'mkdir -p "$dir/bin" "$dir/home"',
    'export HOME="$dir/home" GRADLE_USER_HOME="$dir/home/.gradle" ANDROID_GRADLE_ZIP_CACHE="$dir/home/.cache/daemon-gradle-wrapper"',
    'printf \'#!/usr/bin/env bash\\nwhile (( $# )); do case "$1" in -o) out=$2; shift ;; http*) echo "$1" >> "%s/urls" ;; esac; shift; done\\nprintf "%%s" "$CURL_BODY" > "$out"\\n\' "$dir" > "$dir/bin/curl"',
    'chmod +x "$dir/bin/curl"',
    'export PATH="$dir/bin:$PATH"',
    'status=0',
    `{ ${call}; } || status=$?`,
    'printf -- "---\\n"; cat "$dir/urls" 2>/dev/null || :',
    'printf -- "---\\n"; (cd "$dir/home" && find . -type f | sort | while read -r f; do printf "%s %s\\n" "$f" "$(sha256sum < "$f" | cut -c1-12)"; done)',
    'exit "$status"',
  ].join('\n');
  const result = spawnSync('bash', ['-c', script], { encoding: 'utf8', timeout: 10_000, env: { ...process.env, CURL_BODY: BODY, ...env } });
  const [output = '', urls = '', files = ''] = result.stdout.split('---\n');
  return { status: result.status, stderr: result.stderr, output: output.trim(), urls: urls.split('\n').filter(Boolean), files: files.split('\n').filter(Boolean) };
}

const short = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
// The directory Gradle 9.4.1's own wrapper created for this URL in a local run (#669).
const DIST = `./.gradle/wrapper/dists/gradle-${VERSION}-bin/arn2x92ynaizyzdaamcbpbhtj/gradle-${VERSION}-bin.zip`;
const CACHED = `./.cache/daemon-gradle-wrapper/gradle-${VERSION}-bin.zip`;

it('names the wrapper directory as Gradle does: base 36 of the URL\'s MD5', () => {
  expect(execFileSync('bash', ['-c', `source scripts/android-gradle-cache.sh; android_gradle_dist_hash '${URL}'`]).toString()).toBe('arn2x92ynaizyzdaamcbpbhtj\n');
});

it('downloads and checks the zip on a miss, then serves the checked copy without a request', () => {
  const seed = `android_gradle_seed_wrapper ${VERSION} ${SHA}`;
  const cold = run(seed);
  expect(cold).toMatchObject({ status: 0, output: 'download', urls: [URL] });
  expect(cold.files).toEqual([`${CACHED} ${short(BODY)}`, `${DIST} ${short(BODY)}`]);
  const warm = run(`${seed} > /dev/null; rm -rf "$GRADLE_USER_HOME"; : > "$dir/urls"; ${seed}`);
  expect(warm).toMatchObject({ status: 0, output: 'cache', urls: [] });
  expect(warm.files).toEqual([`${CACHED} ${short(BODY)}`, `${DIST} ${short(BODY)}`]);
});

it('discards a cached zip that does not match the pin and downloads it again', () => {
  const tampered = run(`mkdir -p "$ANDROID_GRADLE_ZIP_CACHE"; echo tampered > "$ANDROID_GRADLE_ZIP_CACHE/gradle-${VERSION}-bin.zip"; android_gradle_seed_wrapper ${VERSION} ${SHA}`);
  expect(tampered).toMatchObject({ status: 0, output: 'download', urls: [URL] });
  expect(tampered.stderr).toContain('::warning::The cached Gradle 9.4.1 distribution does not match its pinned SHA-256');
  expect(tampered.files).toEqual([`${CACHED} ${short(BODY)}`, `${DIST} ${short(BODY)}`]);
});

it('fails, and keeps nothing, when the download does not match the pin', () => {
  const bad = run(`android_gradle_seed_wrapper ${VERSION} ${SHA}`, { CURL_BODY: 'something else' });
  expect(bad.status).not.toBe(0);
  expect(bad.stderr).toContain('does not match its pinned SHA-256');
  expect(bad.files).toEqual([]);
});

it('trims Gradle\'s lock and clean-up files and any other version\'s zip before a save, keeping the downloads', () => {
  const trimmed = run([
    'mkdir -p "$GRADLE_USER_HOME/caches/modules-2/files-2.1/g/a" "$ANDROID_GRADLE_ZIP_CACHE"',
    'echo jar > "$GRADLE_USER_HOME/caches/modules-2/files-2.1/g/a/a.jar"',
    ': > "$GRADLE_USER_HOME/caches/modules-2/modules-2.lock"; : > "$GRADLE_USER_HOME/caches/modules-2/gc.properties"',
    `echo old > "$ANDROID_GRADLE_ZIP_CACHE/gradle-9.0.0-bin.zip"; printf '%s' "$CURL_BODY" > "$ANDROID_GRADLE_ZIP_CACHE/gradle-${VERSION}-bin.zip"`,
    `android_gradle_cache_trim ${VERSION}`,
  ].join('; '));
  expect(trimmed.status).toBe(0);
  expect(trimmed.files).toEqual([`${CACHED} ${short(BODY)}`, `./.gradle/caches/modules-2/files-2.1/g/a/a.jar ${short('jar\n')}`]);
});

// The release lane's calls (#752 N3): the helpers above are tested, so this pins that the lane still calls them, where.
it('seeds the wrapper zip before the first build and trims only after the build, its retry and the exit on failure', () => {
  const lines = readFileSync('scripts/android-release-ci.sh', 'utf8').split('\n');
  const at = (line: string) => {
    const found = lines.flatMap((each, index) => (each === line ? [index] : []));
    expect(found, line).toHaveLength(1);
    return found[0] ?? -1;
  };
  expect(lines.slice(0, 3)).toContain('set -euo pipefail');
  const sourced = at('source scripts/android-gradle-cache.sh');
  // An assignment at the top level, so a failed seed (a zip that does not match its pin) stops the lane under errexit.
  const seed = at('gradle_distribution="$(android_gradle_seed_wrapper "$DAEMON_ANDROID_GRADLE_VERSION" "$DAEMON_ANDROID_GRADLE_SHA256")"');
  const firstBuild = at('build_release || build_status=$?');
  const retry = at('  DAEMON_ANDROID_GRADLE_REFRESH=1 build_release || build_status=$?');
  const exitOnFailure = at('if (( build_status != 0 )); then exit "$build_status"; fi');
  // At the top level and unconditional, so every successful build leaves a trimmed tree for the save step.
  const trim = at('android_gradle_cache_trim "$DAEMON_ANDROID_GRADLE_VERSION"');
  expect([sourced, seed, firstBuild, retry, exitOnFailure, trim]).toEqual([sourced, seed, firstBuild, retry, exitOnFailure, trim].sort((a, b) => a - b));
  // Each helper is called once, at the line above, and nowhere else in the lane.
  for (const name of ['android_gradle_seed_wrapper', 'android_gradle_cache_trim']) {
    expect(lines.filter((each) => each.includes(name)), name).toHaveLength(1);
  }
});
