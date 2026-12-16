#!/usr/bin/env bash
# Sourced by android-release-ci.sh. Recognises the one transient Gradle failure the release lane retries (#669):
# the plugin portal failing to serve foojay-resolver-convention during settings evaluation, before any task runs.
# It also holds the back-off before that retry, which probes the marker where Gradle looks for it (#737, #749).

# Succeeds only for a log whose single failure is that plugin resolution, in either of its two forms (below). Any
# other failure, a second failure beside it, or a log without BUILD FAILED does not match, so the caller fails as before.
android_plugin_portal_flake() {
  local log=$1 plugin=org.gradle.toolchains.foojay-resolver-convention
  [[ -f "$log" ]] || return 1
  [[ "$(grep -c '^\* What went wrong:$' "$log")" == 1 ]] || return 1
  grep -Eq '^BUILD FAILED in ' "$log" || return 1
  if grep -Eq "^Plugin \[id: '${plugin//./\\.}', version: '[^']+'\] was not found in any of the following sources:\$" "$log"; then
    grep -Fq -e "- Plugin Repositories (could not resolve plugin artifact '$plugin:$plugin.gradle.plugin:" "$log"
    return
  fi
  android_foojay_module_failure "$log"
}

# The second form (#752 N1): the marker resolved, then the portal failed to serve the implementation module it points
# to. Gradle 9.4.1 printed this against a local fake portal, through the routing init script. The module must be the
# only entry under "What went wrong", required by the plugin's marker, and the innermost cause Gradle lists must be an
# HTTP 429 or 5xx: the transient answers a wait can outlast. A 403, a POM that does not parse and a TLS failure end in
# other causes, a 404 on the module reads "Could not find", and a failed JAR download "Could not download"; none matches.
android_foojay_module_failure() {
  local log=$1 plugin='org\.gradle\.toolchains\.foojay-resolver-convention' block
  block="$(sed -n '/^\* What went wrong:$/,/^\* Try:$/p' "$log")"
  grep -Eq "^Could not resolve all artifacts for configuration '[^']+'\.\$" <<<"$block" || return 1
  [[ -n "$(android_foojay_module_version "$log")" ]] || return 1
  [[ "$(grep -c '^> ' <<<"$block")" == 1 ]] || return 1
  grep -Eq "^ +settings file '[^']+' > $plugin:$plugin\.gradle\.plugin:[0-9A-Za-z._-]+\$" <<<"$block" || return 1
  # The last, most deeply nested cause.
  grep -E '^ *> ' <<<"$block" | tail -n 1 |
    grep -Eq "^ +> Could not (GET|HEAD) '[^']+'\. Received status code (429|5[0-9][0-9]) from server(: .*)?\$"
}

# The module version from the second form's top entry, or nothing.
android_foojay_module_version() {
  sed -nE 's/^> Could not resolve org\.gradle\.toolchains:foojay-resolver:([0-9A-Za-z._-]+)\.$/\1/p' "$1" | head -n 1
}

# The repositories Gradle searched for the plugin marker, in the order it searched them, from the log's
# "Searched in the following repositories:" list. Prints "<key> <base url>" per line; a name this lane does not know
# prints "unknown -", which a probe round treats as not ready. The list ends at the plugin portal: without
# android-plugin-repositories.gradle it is listed last, and with it Gradle lists the portal that init script adds
# first and asks no other repository for this plugin, though it still names them (and the settings file's own portal,
# renamed "Gradle Central Plugin Repository2").
android_plugin_marker_repositories() {
  local log=$1 name portal=
  # Reads to the end rather than break, so a closed pipe cannot fail the caller under pipefail.
  sed -n '/^  Searched in the following repositories:$/,/^$/p' "$log" | sed -n 's/^    \(.*[^ ]\) *$/\1/p' |
    while IFS= read -r name; do
      [[ -z "${portal:-}" ]] || continue
      case "$name" in
        MavenRepo) echo 'central https://repo.maven.apache.org/maven2' ;;
        Google) echo 'google https://dl.google.com/dl/android/maven2' ;;
        'Gradle Central Plugin Repository') echo 'portal https://plugins.gradle.org/m2'; portal=1 ;;
        *) echo 'unknown -' ;;
      esac
    done
}

# One probe round, walked the way Gradle walks the repositories (#749): a 404 moves on to the next repository, a 200
# means the marker resolves, and anything else (429, 5xx, timeout) stops the round, as it stops Gradle's resolution.
# Prints "key:status" pairs; succeeds only when the round ends in a 200.
android_plugin_marker_round() {
  local version=$1 repositories=$2 key base status result='' group=org/gradle/toolchains/foojay-resolver-convention
  local marker=org.gradle.toolchains.foojay-resolver-convention.gradle.plugin path=${3:-}
  # The marker's POM by default; the module form (#752 N1) passes the implementation module's POM path instead.
  [[ -n "$path" ]] || path="$group/$marker/$version/$marker-$version.pom"
  while read -r key base; do
    [[ -n "$key" ]] || continue
    status=unknown
    if [[ "$base" != - ]]; then
      status="$(curl --silent --output /dev/null --location --max-time 10 --write-out '%{http_code}' "$base/$path")" || :
    fi
    result+="${result:+,}$key:${status:-000}"
    [[ "$status" == 404 ]] && continue
    printf '%s\n' "$result"
    [[ "$status" == 200 ]]
    return
  done <<< "$repositories"
  printf '%s\n' "${result:-none}"
  return 1
}

# Back-off before the single retry (#737, #749). Probe 0 records what each repository answered when the build failed.
# Then the lane waits 30, 45, 60, 90 and 120 s (at most 345 s, plus at most 10 s per request), probing after each
# wait, and stops at the first round that would resolve the marker. The retry follows either way.
android_plugin_portal_wait() {
  local log=$1 metadata=$2 version repositories attempt=0 round wait path=''
  version="$(sed -nE "s/^Plugin \[id: 'org\.gradle\.toolchains\.foojay-resolver-convention', version: '([0-9A-Za-z._-]+)'\] was not found.*/\1/p" "$log" | head -n 1)"
  repositories="$(android_plugin_marker_repositories "$log")"
  # The module form names no repository list: the routing init script sends the module to the portal alone.
  if [[ -z "$version" ]] && version="$(android_foojay_module_version "$log")" && [[ -n "$version" ]]; then
    repositories='portal https://plugins.gradle.org/m2'
    path="org/gradle/toolchains/foojay-resolver/$version/foojay-resolver-$version.pom"
  fi
  if [[ -z "$version" || -z "$repositories" ]]; then
    printf 'plugin_portal_probe=%s\n' "$([[ -z "$version" ]] && echo no-version || echo no-repositories)" >> "$metadata"
    sleep 30
    return 0
  fi
  for wait in 0 30 45 60 90 120; do
    (( wait == 0 )) || sleep "$wait"
    # Probe 0 is evidence only: the build failed a moment ago, so one good answer then does not end the wait.
    if round="$(android_plugin_marker_round "$version" "$repositories" "$path")" && (( attempt > 0 )); then
      printf 'plugin_portal_probe_%s=%s\nplugin_portal_ready=%s\n' "$attempt" "$round" "$attempt" >> "$metadata"
      return 0
    fi
    printf 'plugin_portal_probe_%s=%s\n' "$attempt" "$round" >> "$metadata"
    attempt=$((attempt + 1))
  done
  printf 'plugin_portal_ready=no\n' >> "$metadata"
  return 0
}
