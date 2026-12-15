#!/usr/bin/env bash
# Sourced by android-release-ci.sh. Recognises the one transient Gradle failure the release lane retries (#669):
# the plugin portal failing to serve foojay-resolver-convention during settings evaluation, before any task runs.
# It also holds the back-off before that retry (#737).

# Succeeds only for a log whose single failure is that plugin resolution. Any other failure, a second failure
# beside it, or a log without BUILD FAILED does not match, so the caller fails as before.
android_plugin_portal_flake() {
  local log=$1 plugin=org.gradle.toolchains.foojay-resolver-convention
  [[ -f "$log" ]] || return 1
  [[ "$(grep -c '^\* What went wrong:$' "$log")" == 1 ]] || return 1
  grep -Eq "^Plugin \[id: '${plugin//./\\.}', version: '[^']+'\] was not found in any of the following sources:\$" "$log" \
    || return 1
  grep -Fq -e "- Plugin Repositories (could not resolve plugin artifact '$plugin:$plugin.gradle.plugin:" "$log" || return 1
  grep -Eq '^BUILD FAILED in ' "$log"
}

# Back-off before the single retry. Probes the plugin marker on the portal (the only repository that serves it) every
# 20 s, at most 6 times, and records each HTTP status; the retry follows either way, so a probe never fails the lane.
android_plugin_portal_wait() {
  local log=$1 metadata=$2 version attempt status group=org/gradle/toolchains/foojay-resolver-convention
  local marker=org.gradle.toolchains.foojay-resolver-convention.gradle.plugin
  version="$(sed -nE "s/^Plugin \[id: 'org\.gradle\.toolchains\.foojay-resolver-convention', version: '([0-9A-Za-z._-]+)'\] was not found.*/\1/p" "$log" | head -n 1)"
  for attempt in 1 2 3 4 5 6; do
    sleep 20
    [[ -n "$version" ]] || { printf 'plugin_portal_probe=no-version\n' >> "$metadata"; return 0; }
    status="$(curl --silent --output /dev/null --head --location --max-time 15 --write-out '%{http_code}' \
      "https://plugins.gradle.org/m2/$group/$marker/$version/$marker-$version.pom")" || :
    printf 'plugin_portal_probe_%s=%s\n' "$attempt" "${status:-none}" >> "$metadata"
    [[ "$status" == 200 ]] && return 0
  done
  return 0
}
