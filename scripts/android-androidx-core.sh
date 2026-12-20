# shellcheck shell=bash
# The androidx.core the Android release resolves (#809): read exactly from Gradle's dependencyInsight report and held to
# the version docs/RELEASE.md pins for DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION, whose manifest is inside that AAR.

# The selected version: the first `androidx.core:core:<version>` header, pre-release suffix included.
android_androidx_core_resolved() {
  local report=$1 line
  line="$(grep -m1 -E '^androidx\.core:core:[^[:space:]]+' "$report" || :)"
  line="${line%%[[:space:]]*}"
  printf '%s\n' "${line#androidx.core:core:}"
}

# The version in RELEASE.md's DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION row (`androidx.core` <version>).
android_androidx_core_pinned() {
  local release=$1 row prefix='`androidx.core` '
  row="$(grep -m1 -F 'DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION' "$release" || :)"
  row="$(grep -m1 -oE '`androidx\.core` [^[:space:]]+' <<< "$row" || :)"
  printf '%s\n' "${row#"$prefix"}"
}

# Prints the resolved version; fails when either is missing or they differ.
android_androidx_core_check() {
  local resolved pinned
  resolved="$(android_androidx_core_resolved "$1")"
  pinned="$(android_androidx_core_pinned "$2")"
  if [[ -z "$resolved" ]]; then echo 'No resolved androidx.core:core in the release runtime classpath.' >&2; return 1; fi
  if [[ -z "$pinned" ]]; then echo "No androidx.core pin in $2." >&2; return 1; fi
  if [[ "$resolved" != "$pinned" ]]; then
    echo "resolved androidx.core $resolved, RELEASE.md pins $pinned: re-read the AAR manifest and update the pin (#809)." >&2
    return 1
  fi
  printf '%s\n' "$resolved"
}
