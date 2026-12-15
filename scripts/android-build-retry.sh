#!/usr/bin/env bash
# Sourced by android-release-ci.sh. Recognises the one transient Gradle failure the release lane retries (#669):
# the plugin portal failing to serve foojay-resolver-convention during settings evaluation, before any task runs.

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
