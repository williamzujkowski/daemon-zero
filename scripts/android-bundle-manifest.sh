#!/usr/bin/env bash
# Sourced by the Android release lane (#806): fail when the shipped JS/Hermes bundle carries package.json. Hermes
# packs overlapping strings into one table, so a bounded marker misses; these are fixed strings matched anywhere.
# Every failure path returns 1 explicitly: a sourced function cannot rely on its caller's errexit.

# android_manifest_markers <package.json>
# Prints the markers, one per line: the packageManager value (`pnpm@<version>`) and each distinct
# `tsx scripts/<file>.ts` command the scripts run. Both are read from package.json, never hard-coded.
android_manifest_markers() {
  local package_json=${1:?usage: android_manifest_markers <package.json>} markers
  if ! command -v jq > /dev/null 2>&1; then
    echo 'android_manifest_markers: jq is required to read package.json' >&2; return 1
  fi
  if ! markers="$(jq -r '(.packageManager // empty), ([.scripts // {} | .[] | scan("\\btsx scripts/[\\w.-]+\\.ts\\b")] | unique | .[])' "$package_json")"; then
    echo "android_manifest_markers: jq could not read $package_json" >&2; return 1
  fi
  if [[ "$markers" != *@* ]]; then
    echo "android_manifest_markers: $package_json has no packageManager pin" >&2; return 1
  fi
  printf '%s\n' "$markers"
}

# android_check_bundle_manifest <bundle> <package.json>
# The bundle is `assets/index.android.bundle` from the APK or AAB (Hermes bytecode or plain JS). Lists every
# marker found and returns 1; prints a one-line pass otherwise.
android_check_bundle_manifest() {
  local bundle=$1 package_json=$2 markers found status=0
  if [[ ! -s "$bundle" || ! -f "$package_json" ]]; then
    echo "android_check_bundle_manifest: missing or empty $bundle, or missing $package_json" >&2; return 1
  fi
  markers="$(android_manifest_markers "$package_json")" || return 1
  # grep exits 1 for no match, which is the pass; 2 is an error and must not read as one.
  found="$(grep -aoF -e "$markers" -- "$bundle")" || status=$?
  if (( status > 1 )); then
    echo "android_check_bundle_manifest: grep failed on $bundle" >&2; return 1
  fi
  found="$(sort -u <<< "$found")"
  if [[ -n "$found" ]]; then
    printf 'android_check_bundle_manifest: %s carries package.json strings:\n%s\n' "$bundle" "$found" >&2; return 1
  fi
  printf 'No package.json marker in %s (%s markers checked)\n' "$bundle" "$(wc -l <<< "$markers" | tr -d ' ')"
}
