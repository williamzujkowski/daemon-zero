#!/usr/bin/env bash
# Sourced by the Android release scripts (#753): check that a built APK carries the versionCode and
# versionName app.json holds, read from `aapt2 dump badging`, so a stale or wrong code never ships.
# Every failure path returns 1 explicitly: a sourced function cannot rely on its caller's errexit.

# Prints the aapt2 to use under <sdk>: build-tools 37.0.0 (what the bootstrap and the CI lane install)
# when present, else the newest installed build-tools by version order. Fails when there is none.
android_find_aapt2() {
  local sdk=${1:?usage: android_find_aapt2 <android-sdk>} newest
  if [[ -x "$sdk/build-tools/37.0.0/aapt2" ]]; then
    printf '%s\n' "$sdk/build-tools/37.0.0/aapt2"
    return 0
  fi
  newest="$(printf '%s\n' "$sdk"/build-tools/*/aapt2 | sort -V | tail -n 1)"
  if [[ ! -x "$newest" ]]; then
    echo "android_find_aapt2: no aapt2 under $sdk/build-tools; install build-tools;37.0.0" >&2
    return 1
  fi
  printf '%s\n' "$newest"
}

# android_check_apk_version <badging-file> <app.json>
# Expected values come from app.json as Expo's prebuild writes them (versionCode, and versionName as
# `android.version ?? version`), never from the generated build.gradle. The badging file must hold
# exactly one `package:` line; its quoted values are compared whole, so '30' never matches 3.
android_check_apk_version() {
  local badging=$1 app_json=$2 expected_code expected_name each line found=0 actual_code actual_name
  local code_re=" versionCode='([^']*)'" name_re=" versionName='([^']*)'"
  if ! command -v jq > /dev/null 2>&1; then
    echo 'android_check_apk_version: jq is required to read app.json' >&2; return 1
  fi
  if [[ ! -f "$badging" || ! -f "$app_json" ]]; then
    echo "android_check_apk_version: missing $badging or $app_json" >&2; return 1
  fi
  if ! expected_code="$(jq -r '.expo.android.versionCode' "$app_json")" ||
    ! expected_name="$(jq -r '.expo.android.version // .expo.version' "$app_json")"; then
    echo "android_check_apk_version: jq could not read $app_json" >&2; return 1
  fi
  if [[ ! "$expected_code" =~ ^[1-9][0-9]*$ ]]; then
    echo "android_check_apk_version: $app_json expo.android.versionCode is '$expected_code', not a positive integer" >&2; return 1
  fi
  if [[ -z "$expected_name" || "$expected_name" == null ]]; then
    echo "android_check_apk_version: $app_json has no expo.android.version or expo.version" >&2; return 1
  fi
  while IFS= read -r each || [[ -n "$each" ]]; do
    if [[ "$each" == 'package: '* ]]; then line=$each; found=$((found + 1)); fi
  done < "$badging"
  if (( found != 1 )); then
    echo "android_check_apk_version: expected exactly one package: line in $badging, found $found" >&2; return 1
  fi
  if [[ ! "$line" =~ $code_re ]]; then
    echo "android_check_apk_version: the package: line has no versionCode: $line" >&2; return 1
  fi
  actual_code=${BASH_REMATCH[1]}
  if [[ ! "$line" =~ $name_re ]]; then
    echo "android_check_apk_version: the package: line has no versionName: $line" >&2; return 1
  fi
  actual_name=${BASH_REMATCH[1]}
  if [[ "$actual_code" != "$expected_code" ]]; then
    echo "android_check_apk_version: versionCode mismatch: APK '$actual_code', app.json '$expected_code'" >&2; return 1
  fi
  if [[ "$actual_name" != "$expected_name" ]]; then
    echo "android_check_apk_version: versionName mismatch: APK '$actual_name', app.json '$expected_name'" >&2; return 1
  fi
  printf 'APK version matches app.json: versionCode=%s versionName=%s\n' "$actual_code" "$actual_name"
}
