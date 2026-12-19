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

// The second form (#752 N1): the marker resolved, then the portal answered 429 for the implementation module's POM.
// Gradle 9.4.1's own output from a local run (agent container, not a hosted runner) against a fake portal at
// 127.0.0.1, with scripts/android-plugin-repositories.gradle and a composite whose included build requests the plugin,
// as React Native's does. Only the JVM's "Picked up" lines were removed. It has not yet been seen in a hosted log.
const moduleLog = readFileSync('tests/fixtures/android-build/foojay-resolver-module-local-9.4.1.txt', 'utf8');
function moduleReplaced(from: string, to: string): string {
  expect(moduleLog).toContain(from);
  return moduleLog.replaceAll(from, to);
}
const MODULE_429 = 'Received status code 429 from server: Too Many Requests';

it('matches the foojay-resolver module form, whatever the status or version', () => {
  expect(matches(moduleLog)).toBe(true);
  // The same local run with the fake portal answering 503.
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 503 from server: Service Unavailable'))).toBe(true);
  expect(matches(moduleReplaced('foojay-resolver:1.0.0.', 'foojay-resolver:1.0.1.'))).toBe(true);
});

it('does not match a module the portal does not have, another dependency, or a second entry', () => {
  // Gradle 9.4.1's text when the fake portal answered 404 for the module POM: missing, not a transient failure.
  const missing = moduleReplaced('> Could not resolve org.gradle.toolchains:foojay-resolver:1.0.0.\n  Required by:',
    '> Could not find org.gradle.toolchains:foojay-resolver:1.0.0.\n  Required by:');
  expect(matches(missing)).toBe(false);
  // And when the POM resolved but the JAR download answered 503: not this form.
  expect(matches(moduleReplaced('> Could not resolve org.gradle.toolchains:foojay-resolver:1.0.0.\n  Required by:',
    '> Could not download foojay-resolver-1.0.0.jar (org.gradle.toolchains:foojay-resolver:1.0.0)\n  Required by:'))).toBe(false);
  expect(matches(moduleReplaced('org.gradle.toolchains:foojay-resolver:1.0.0', 'com.example:other:1.0.0'))).toBe(false);
  // Required by something other than the foojay plugin's marker.
  expect(matches(moduleReplaced(' > org.gradle.toolchains.foojay-resolver-convention:org.gradle.toolchains.foojay-resolver-convention.gradle.plugin:1.0.0',
    ' > com.example:plugin:1.0.0'))).toBe(false);
  const second = '> Could not resolve com.example:other:2.0.0.\n  Required by:\n      root project :\n';
  expect(matches(moduleReplaced('\n* Try:', `\n${second}\n* Try:`))).toBe(false);
  expect(matches(moduleReplaced('BUILD FAILED in 30s', 'BUILD SUCCESSFUL in 30s'))).toBe(false);
  expect(matches(moduleReplaced('* What went wrong:\n', '* What went wrong:\nExecution failed.\n\n* What went wrong:\n'))).toBe(false);
});

// The back-off before the retry (#737, #749). curl and sleep are stubs on PATH: each curl call takes the next status
// from a list and records its URL, and each sleep records its duration.
function stubbed(call: string, statuses: string[], log: string, repositories = ''): { output: string; urls: string[]; sleeps: string[] } {
  const script = [
    'set -euo pipefail',
    'source scripts/android-build-retry.sh',
    'dir=$(mktemp -d)',
    "trap 'rm -rf \"$dir\"' EXIT",
    'mkdir "$dir/bin"',
    'cat > "$dir/log"',
    'printf "%s\\n" $STATUSES > "$dir/statuses"',
    'printf \'#!/usr/bin/env bash\\necho "$1" >> "%s/sleeps"\\n\' "$dir" > "$dir/bin/sleep"',
    'printf \'#!/usr/bin/env bash\\nprintf "%%s\\\\n" "${@: -1}" >> "%s/urls"\\nprintf "%%s\\\\n" "$*" >> "%s/args"\\nhead -n 1 "%s/statuses"\\nsed -i 1d "%s/statuses"\\n\' "$dir" "$dir" "$dir" "$dir" > "$dir/bin/curl"',
    'chmod +x "$dir/bin/sleep" "$dir/bin/curl"',
    'export PATH="$dir/bin:$PATH"',
    call,
    'printf "%s\\n" "---"; cat "$dir/urls" 2>/dev/null || :; printf "%s\\n" "---"; cat "$dir/sleeps" 2>/dev/null || :',
    // Gradle GETs the POM on a first resolution, so the probe does too (the #738 probe used HEAD).
    'if grep -qE -- "(^| )(--head|-I)( |$)" "$dir/args" 2>/dev/null; then echo "curl was asked for HEAD" >&2; exit 9; fi',
  ].join('\n');
  const output = execFileSync('bash', ['-c', script], {
    input: log,
    timeout: 10_000,
    stdio: 'pipe',
    env: { ...process.env, STATUSES: statuses.join(' '), REPOS: repositories },
  }).toString();
  const [result = '', urls = '', sleeps = ''] = output.split('---\n');
  return { output: result, urls: urls.split('\n').filter(Boolean), sleeps: sleeps.split('\n').filter(Boolean) };
}

const MARKER = 'org.gradle.toolchains.foojay-resolver-convention.gradle.plugin';
const MARKER_PATH = `org/gradle/toolchains/foojay-resolver-convention/${MARKER}/1.0.0/${MARKER}-1.0.0.pom`;
const CENTRAL = `https://repo.maven.apache.org/maven2/${MARKER_PATH}`;
const GOOGLE = `https://dl.google.com/dl/android/maven2/${MARKER_PATH}`;
const PORTAL = `https://plugins.gradle.org/m2/${MARKER_PATH}`;
const REPOSITORIES = 'central https://repo.maven.apache.org/maven2\ngoogle https://dl.google.com/dl/android/maven2\nportal https://plugins.gradle.org/m2\n';

it('reads the repositories Gradle searched, in its order, from the failure', () => {
  const list = (log: string): string => stubbed('android_plugin_marker_repositories "$dir/log"', [], log).output;
  expect(list(portalLog)).toBe(REPOSITORIES);
  // A repository this lane does not know cannot be probed; it is kept in place as unknown.
  expect(list(replaced('    Google\n', '    Corporate Mirror\n'))).toBe(
    'central https://repo.maven.apache.org/maven2\nunknown -\nportal https://plugins.gradle.org/m2\n',
  );
  // The list ends at the blank line: later indented text is not a repository.
  expect(list(replaced('\n* Try:', '\n    Not A Repository\n* Try:'))).toBe(REPOSITORIES);
  expect(list('BUILD FAILED in 3s\n')).toBe('');
});

it('reads only the plugin portal when the init script routes the plugin there, though Gradle names every repository', () => {
  const list = (log: string): string => stubbed('android_plugin_marker_repositories "$dir/log"', [], log).output;
  // Gradle 9.4.1's list with scripts/android-plugin-repositories.gradle, from a local run against the same settings
  // (#749): the init script's portal first, then the settings file's three, its own portal renamed.
  const routed = replaced(
    '    MavenRepo\n    Google\n    Gradle Central Plugin Repository\n',
    '    Gradle Central Plugin Repository\n    MavenRepo\n    Google\n    Gradle Central Plugin Repository2\n',
  );
  expect(matches(routed)).toBe(true);
  expect(list(routed)).toBe('portal https://plugins.gradle.org/m2\n');
  // The probe then asks the portal alone, as Gradle does: its 404 is not followed by Maven Central's 200.
  expect(backOff(['404', '404', '404', '404', '404', '404'], routed).urls).toEqual(Array.from({ length: 6 }, () => PORTAL));
});

// The same local setup with the fake portal answering 403, serving a POM that is not XML, and redirecting the module
// POM to an HTTPS host with an untrusted certificate (as the real portal redirects downloads to its CDN). Gradle's own
// output; each ends in a cause no wait would change, so none is retried (#758 review 7769478369, N1).
it('does not match the module form when the innermost cause is not a 429 or 5xx', () => {
  const logs = {
    403: readFileSync('tests/fixtures/android-build/foojay-resolver-module-local-9.4.1-403.txt', 'utf8'),
    parse: readFileSync('tests/fixtures/android-build/foojay-resolver-module-local-9.4.1-parse.txt', 'utf8'),
    tls: readFileSync('tests/fixtures/android-build/foojay-resolver-module-local-9.4.1-tls.txt', 'utf8'),
  };
  for (const [name, log] of Object.entries(logs)) {
    expect(log, name).toContain('> Could not resolve org.gradle.toolchains:foojay-resolver:1.0.0.');
    expect(matches(log), name).toBe(false);
  }
  // A 5xx or 429 innermost, after the same nesting, still matches; any other status does not.
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 502 from server: Bad Gateway'))).toBe(true);
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 401 from server: Unauthorized'))).toBe(false);
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 4290 from server: Too Many Requests'))).toBe(false);
});

// Constructed from the fixture (#758 review 7769525819, finding 4): the same entry under another heading is not the
// settings classpath resolution this lane retries.
it('needs the classpath-resolution heading above the module entry', () => {
  expect(matches(moduleReplaced("Could not resolve all artifacts for configuration 'classpath'.",
    "Could not resolve all dependencies for configuration ':app:releaseRuntimeClasspath'."))).toBe(false);
  expect(matches(moduleReplaced("Could not resolve all artifacts for configuration 'classpath'.",
    "A problem occurred evaluating settings 'root'."))).toBe(false);
});

// Pins from the #758 gate-integrity review (7769525819) that no fixture held (#759).
it('reads the classpath heading only inside the error block, and the status line to its end, in either request form', () => {
  const heading = "Could not resolve all artifacts for configuration 'classpath'.";
  // The heading printed earlier in the log, outside "What went wrong", does not stand in for the one the block lacks.
  const moved = moduleReplaced(heading, "A problem occurred evaluating settings 'root'.").replace('FAILURE: Build failed', `${heading}\n\nFAILURE: Build failed`);
  expect(moved).toContain(`${heading}\n\nFAILURE`);
  expect(matches(moved)).toBe(false);
  // The heading starts its line (#835 N5): the same words after other text are another message.
  expect(matches(moduleReplaced(heading, `Caused by: ${heading}`))).toBe(false);
  // Gradle prints `Could not HEAD` for a HEAD request; the same 429 or 5xx after it is the same transient failure.
  expect(matches(moduleReplaced("> Could not GET 'http", "> Could not HEAD 'http"))).toBe(true);
  expect(matches(moduleReplaced("> Could not GET 'http", "> Could not PUT 'http"))).toBe(false);
  // The line ends after "from server" or its reason: more text glued on is another message.
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 503 from server'))).toBe(true);
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 503 from serverless-proxy'))).toBe(false);
  expect(matches(moduleReplaced(MODULE_429, 'Received status code 503 from server.'))).toBe(false);
});

it('probes the module POM at the portal alone for the module form', () => {
  const module = 'org/gradle/toolchains/foojay-resolver/1.0.0/foojay-resolver-1.0.0.pom';
  const result = backOff(['429', '429', '200'], moduleLog);
  expect(result.metadata).toBe('plugin_portal_probe_0=portal:429\nplugin_portal_probe_1=portal:429\nplugin_portal_probe_2=portal:200\nplugin_portal_ready=2\n');
  expect(result.urls).toEqual(Array.from({ length: 3 }, () => `https://plugins.gradle.org/m2/${module}`));
  expect(result.sleeps).toEqual(['30', '45']);
});

function round(statuses: string[], repositories = REPOSITORIES): { output: string; ready: boolean; urls: string[] } {
  const call = `if android_plugin_marker_round 1.0.0 "$(printf '%s' "$REPOS")"; then echo ready; else echo waiting; fi`;
  const result = stubbed(call, statuses, '', repositories);
  const [line = '', verdict = ''] = result.output.trim().split('\n');
  return { output: line, ready: verdict === 'ready', urls: result.urls };
}

it('walks the repositories as Gradle does: a 404 moves on, a 200 resolves', () => {
  expect(round(['404', '404', '200'])).toEqual({
    output: 'central:404,google:404,portal:200', ready: true, urls: [CENTRAL, GOOGLE, PORTAL],
  });
  expect(round(['404', '404', '404'])).toEqual({
    output: 'central:404,google:404,portal:404', ready: false, urls: [CENTRAL, GOOGLE, PORTAL],
  });
});

it('stops a round at any answer other than 404, as Gradle stops resolving there (#749)', () => {
  // Run 49705673682: the portal answered 200 to the old probe, but Gradle asks Maven Central first.
  expect(round(['429', '404', '200'])).toEqual({ output: 'central:429', ready: false, urls: [CENTRAL] });
  expect(round(['404', '503', '200'])).toEqual({ output: 'central:404,google:503', ready: false, urls: [CENTRAL, GOOGLE] });
  expect(round(['000'])).toEqual({ output: 'central:000', ready: false, urls: [CENTRAL] });
  expect(round(['404', '404', '301'])).toMatchObject({ output: 'central:404,google:404,portal:301', ready: false });
});

it('treats an unknown repository as not ready without requesting it', () => {
  const repositories = 'central https://repo.maven.apache.org/maven2\nunknown -\nportal https://plugins.gradle.org/m2\n';
  expect(round(['404', '200'], repositories)).toEqual({ output: 'central:404,unknown:unknown', ready: false, urls: [CENTRAL] });
  expect(round([], '')).toEqual({ output: 'none', ready: false, urls: [] });
});

function backOff(statuses: string[], log = portalLog): { metadata: string; urls: string[]; sleeps: string[] } {
  const result = stubbed('android_plugin_portal_wait "$dir/log" "$dir/metadata"; cat "$dir/metadata"', statuses, log);
  return { metadata: result.output, urls: result.urls, sleeps: result.sleeps };
}

it('records the answers at the failure, then waits and stops at the first round that resolves', () => {
  const ok = ['404', '404', '200'];
  const result = backOff(['429', '429', ...ok]);
  expect(result.metadata).toBe(
    'plugin_portal_probe_0=central:429\nplugin_portal_probe_1=central:429\n' +
      'plugin_portal_probe_2=central:404,google:404,portal:200\nplugin_portal_ready=2\n',
  );
  expect(result.sleeps).toEqual(['30', '45']);
  // A good answer at the moment of failure is evidence only; the lane still waits once before retrying.
  expect(backOff([...ok, ...ok]).sleeps).toEqual(['30']);
});

it('gives up after the bounded schedule and still lets the retry run', () => {
  const result = backOff(Array<string>(12).fill('429'));
  expect(result.metadata.trim().split('\n')).toEqual([
    ...['0', '1', '2', '3', '4', '5'].map((n) => `plugin_portal_probe_${n}=central:429`),
    'plugin_portal_ready=no',
  ]);
  expect(result.sleeps).toEqual(['30', '45', '60', '90', '120']);
});

it('probes nothing when the log names no version or no repositories, after one wait', () => {
  expect(backOff(['200'], 'BUILD FAILED in 3s\n')).toEqual({ metadata: 'plugin_portal_probe=no-version\n', urls: [], sleeps: ['30'] });
  const unlisted = portalLog
    .split('\n')
    .filter((line) => line !== '  Searched in the following repositories:' && !line.startsWith('    '))
    .join('\n');
  expect(unlisted).not.toBe(portalLog);
  expect(backOff(['200'], unlisted)).toEqual({ metadata: 'plugin_portal_probe=no-repositories\n', urls: [], sleeps: ['30'] });
});

// build-android-release.sh with expo prebuild, the wrapper and aapt2 as stubs in a scratch copy. The aapt2 stub
// reports the version app.json holds, so the run also reaches the APK version check after Gradle (#753).
const appJson = JSON.parse(readFileSync('app.json', 'utf8')) as { expo: { version: string; android: { versionCode: number } } };
const BADGING = `package: name='com.daemonzero.app' versionCode='${String(appJson.expo.android.versionCode)}' versionName='${appJson.expo.version}'`;
const VERSION_CHECKED = `APK version matches app.json: versionCode=${String(appJson.expo.android.versionCode)} versionName=${appJson.expo.version}`;

function releaseBuild(refresh: string | undefined): string[] {
  const script = [
    'set -euo pipefail',
    'dir=$(mktemp -d)',
    "trap 'rm -rf \"$dir\"' EXIT",
    'mkdir -p "$dir/repo/scripts" "$dir/bin" "$dir/sdk/build-tools/37.0.0"',
    'cp scripts/build-android-release.sh scripts/android-apk-version.sh "$dir/repo/scripts/"',
    'cp app.json "$dir/repo/"',
    `printf '#!/usr/bin/env bash\\necho "%s"\\n' "$BADGING" > "$dir/sdk/build-tools/37.0.0/aapt2"`,
    'chmod +x "$dir/sdk/build-tools/37.0.0/aapt2"',
    'echo "{}" > "$dir/repo/package.json"',
    ': > "$dir/key.p12"',
    // The prebuild stub generates an android/ project whose gradlew prints its arguments.
    'printf \'#!/usr/bin/env bash\\nmkdir -p android/app/build\\nprintf "#!/usr/bin/env bash\\\\necho \\\\"\\\\$*\\\\"\\\\n" > android/gradlew\\nchmod +x android/gradlew\\n\' > "$dir/bin/pnpm"',
    'chmod +x "$dir/bin/pnpm"',
    'PATH="$dir/bin:$PATH" ANDROID_HOME="$dir/sdk" DAEMON_ANDROID_KEYSTORE="$dir/key.p12" DAEMON_ANDROID_STORE_PASSWORD=x \\',
    '  DAEMON_ANDROID_KEY_ALIAS=x DAEMON_ANDROID_KEY_PASSWORD=x DAEMON_ANDROID_EMULATOR_APK_ONLY=1 \\',
    '  bash "$dir/repo/scripts/build-android-release.sh" | tail -n 2',
  ].join('\n');
  const env: NodeJS.ProcessEnv = { ...process.env, BADGING };
  delete env.DAEMON_ANDROID_GRADLE_REFRESH;
  delete env.DAEMON_ANDROID_GRADLE_SHA256;
  if (refresh !== undefined) env.DAEMON_ANDROID_GRADLE_REFRESH = refresh;
  return execFileSync('bash', ['-c', script], { timeout: 10_000, stdio: 'pipe', env }).toString().trim().split('\n');
}

/** The arguments the Gradle stub printed, after checking the build went on to pass the APK version check. */
function gradleArgs(refresh: string | undefined): string {
  const [args, checked] = releaseBuild(refresh);
  expect(checked).toBe(VERSION_CHECKED);
  return args ?? '';
}

it('passes --refresh-dependencies to Gradle only on the plugin-portal retry', () => {
  // The plugin-repository init script on every build, the retry included (#749).
  const base = '--no-daemon --max-workers=2 -I ../scripts/android-plugin-repositories.gradle -I ../scripts/android-signing.gradle';
  expect(gradleArgs(undefined)).toBe(`${base} -PreactNativeArchitectures=x86_64 :app:assembleRelease`);
  expect(gradleArgs('0')).toBe(`${base} -PreactNativeArchitectures=x86_64 :app:assembleRelease`);
  expect(gradleArgs('1')).toBe(`${base} --refresh-dependencies -PreactNativeArchitectures=x86_64 :app:assembleRelease`);
});
