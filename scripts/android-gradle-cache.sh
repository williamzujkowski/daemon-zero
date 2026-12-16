#!/usr/bin/env bash
# Sourced by android-release-ci.sh and the Android workflow. The download cache's side of the release lane (#669):
# the Gradle wrapper distribution kept as its checked zip, and the trim before a `main` run saves the cache.

# Where the cached zip lives. The wrapper deletes its own copy after unpacking, so the lane keeps this one.
ANDROID_GRADLE_ZIP_CACHE="${ANDROID_GRADLE_ZIP_CACHE:-$HOME/.cache/daemon-gradle-wrapper}"

# The wrapper's directory for a distribution URL: base 36 of the URL's MD5, as Gradle's PathAssembler names it.
android_gradle_dist_hash() {
  python3 -I -c '
import hashlib, sys
n = int.from_bytes(hashlib.md5(sys.argv[1].encode()).digest(), "big")
digits = "0123456789abcdefghijklmnopqrstuvwxyz"
out = ""
while n:
    n, r = divmod(n, 36)
    out = digits[r] + out
print(out or "0")' "$1"
}

# Puts the pinned distribution zip where the wrapper looks before downloading. The cached zip is checked against the
# pinned SHA-256 first; one that does not match is discarded and downloaded again. The wrapper then checks it once more
# against distributionSha256Sum before unpacking, exactly as it checks its own download. Prints cache or download.
android_gradle_seed_wrapper() {
  local version=$1 sha=$2 gradle_home=${GRADLE_USER_HOME:-$HOME/.gradle} name url zip dist source=cache
  name="gradle-$version-bin.zip"
  url="https://services.gradle.org/distributions/$name"
  zip="$ANDROID_GRADLE_ZIP_CACHE/$name"
  mkdir -p "$ANDROID_GRADLE_ZIP_CACHE"
  if [[ -f "$zip" ]] && ! printf '%s  %s\n' "$sha" "$zip" | sha256sum --check --status; then
    echo "::warning::The cached Gradle $version distribution does not match its pinned SHA-256; downloading it again." >&2
    rm -f -- "$zip"
  fi
  if [[ ! -f "$zip" ]]; then
    source=download
    curl --fail --silent --show-error --location --retry 3 --retry-max-time 120 --max-time 120 "$url" -o "$zip.part"
    printf '%s  %s\n' "$sha" "$zip.part" | sha256sum --check --status || {
      rm -f -- "$zip.part"
      echo "The downloaded Gradle $version distribution does not match its pinned SHA-256." >&2
      return 1
    }
    mv -- "$zip.part" "$zip"
  fi
  dist="$gradle_home/wrapper/dists/gradle-$version-bin/$(android_gradle_dist_hash "$url")"
  mkdir -p "$dist"
  cp -- "$zip" "$dist/$name"
  printf '%s\n' "$source"
}

# Before a save: Gradle's lock and clean-up state are not downloads, and a zip of any other version is not needed.
android_gradle_cache_trim() {
  local version=$1 gradle_home=${GRADLE_USER_HOME:-$HOME/.gradle} zip
  rm -f -- "$gradle_home/caches/modules-2/modules-2.lock" "$gradle_home/caches/modules-2/gc.properties"
  for zip in "$ANDROID_GRADLE_ZIP_CACHE"/*; do
    [[ -e "$zip" && "${zip##*/}" != "gradle-$version-bin.zip" ]] || continue
    rm -f -- "$zip"
  done
}
