#!/usr/bin/env bash
# Generate disposable native sources and build both release artifacts with external signing.
set -euo pipefail
: "${ANDROID_HOME:?Source the Android SDK environment first}"
: "${DAEMON_ANDROID_KEYSTORE:?Set the absolute keystore path}"
: "${DAEMON_ANDROID_STORE_PASSWORD:?Set the keystore password in the environment}"
: "${DAEMON_ANDROID_KEY_ALIAS:?Set the key alias}"
: "${DAEMON_ANDROID_KEY_PASSWORD:?Set the key password in the environment}"
repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_dir"
source scripts/android-apk-version.sh
[[ "$DAEMON_ANDROID_KEYSTORE" = /* && -f "$DAEMON_ANDROID_KEYSTORE" ]] || {
  echo 'Signing keystore must be an existing absolute path.' >&2; exit 1;
}
export EXPO_NO_TELEMETRY=1
export CI=1
unset NO_COLOR
# Expo rewrites package scripts during prebuild; preserve the checked-in commands.
package_backup="$(mktemp)"
cp package.json "$package_backup"
trap 'cp "$package_backup" "$repo_dir/package.json"; rm -f "$package_backup"' EXIT
prebuild_args=()
if [[ -n "${DAEMON_ANDROID_TEMPLATE_ARCHIVE:-}" ]]; then
  prebuild_args+=(--template "$DAEMON_ANDROID_TEMPLATE_ARCHIVE")
fi
pnpm exec expo prebuild --platform android --no-install "${prebuild_args[@]}"
cp "$package_backup" package.json
cd android
if [[ -n "${DAEMON_ANDROID_GRADLE_SHA256:-}" ]]; then
  : "${DAEMON_ANDROID_GRADLE_VERSION:?Set the pinned Gradle distribution version}"
  : "${DAEMON_ANDROID_GRADLE_WRAPPER_SHA256:?Set the pinned template wrapper checksum}"
  printf '%s  %s\n' "$DAEMON_ANDROID_GRADLE_WRAPPER_SHA256" gradle/wrapper/gradle-wrapper.jar | sha256sum --check
  props=gradle/wrapper/gradle-wrapper.properties
  expected_url="https\\://services.gradle.org/distributions/gradle-${DAEMON_ANDROID_GRADLE_VERSION}-bin.zip"
  test "$(grep '^distributionUrl=' "$props")" = "distributionUrl=$expected_url"
  if grep -q '^distributionSha256Sum=' "$props"; then
    test "$(grep '^distributionSha256Sum=' "$props")" = "distributionSha256Sum=$DAEMON_ANDROID_GRADLE_SHA256"
  else
    printf '\ndistributionSha256Sum=%s\n' "$DAEMON_ANDROID_GRADLE_SHA256" >> "$props"
  fi
fi
tasks=(:app:bundleRelease :app:assembleRelease)
if [[ "${DAEMON_ANDROID_EMULATOR_APK_ONLY:-}" == 1 ]]; then
  tasks=(-PreactNativeArchitectures=x86_64 :app:assembleRelease)
fi
if [[ "${DAEMON_ANDROID_GRADLE_REFRESH:-}" == 1 ]]; then
  # Retry after a plugin-portal failure: ignore the cached absence of the plugin (scripts/android-build-retry.sh).
  tasks=(--refresh-dependencies "${tasks[@]}")
fi
# The foojay plugin from the plugin portal only, so a Maven Central rate limit cannot fail the build (#749).
./gradlew --no-daemon --max-workers=2 -I ../scripts/android-plugin-repositories.gradle -I ../scripts/android-signing.gradle \
  "${tasks[@]}"
# The androidx.core this release resolved (#809): its AAR manifest brings an app permission that RELEASE.md and
# tests/release-permissions.spec.ts pin to that version. Read-only and offline: a report of the graph just built.
./gradlew --no-daemon --offline -I ../scripts/android-plugin-repositories.gradle \
  :app:dependencyInsight --configuration releaseRuntimeClasspath --dependency androidx.core:core > app/build/androidx-core.txt
# The APK must carry the code app.json holds (#753). A missing aapt2 fails the build rather than
# skipping the check. The badging file sits in Gradle's output, so it needs no clean-up of its own.
aapt2="$(android_find_aapt2 "$ANDROID_HOME")"
"$aapt2" dump badging app/build/outputs/apk/release/app-release.apk > app/build/apk-badging.txt
android_check_apk_version app/build/apk-badging.txt ../app.json
