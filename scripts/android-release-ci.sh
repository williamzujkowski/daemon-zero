#!/usr/bin/env bash
# Build and exercise a test-signed release on an isolated, standard GitHub-hosted x86_64 runner.
set -euo pipefail
source scripts/android-emulator-shutdown.sh
source scripts/android-ci-timing.sh
source scripts/android-build-retry.sh
source scripts/android-androidx-core.sh
source scripts/android-gradle-cache.sh
source scripts/android-apk-version.sh
source scripts/android-bundle-manifest.sh
: "${RUNNER_TEMP:?Run on a fresh hosted runner}"
: "${ANDROID_HOME:?Runner Android SDK location is required}"
: "${ANDROID_EVIDENCE_DIR:?Evidence directory is required}"
: "${ANDROID_SOURCE_SHA:?Exact source SHA is required}"
[[ "$(git rev-parse HEAD)" == "$ANDROID_SOURCE_SHA" ]]
if [[ "${ANDROID_FULL_JOURNEY:-0}" == 1 && "${ANDROID_WARNING_REMEDIES:-0}" == 1 ]]; then
  echo "Select one optional Android journey per dispatch so each has its own timing and evidence." >&2
  exit 2
fi
[[ "$(uname -m)" == x86_64 && -c /dev/kvm ]]
# The ephemeral VM is exclusive to this job. Grant the job user access to the existing device.
sudo chown "$(id -u):$(id -g)" /dev/kvm
[[ -r /dev/kvm && -w /dev/kvm ]]

scratch="$(mktemp -d "$RUNNER_TEMP/daemon-android-XXXXXX")"
umask 077
export ANDROID_AVD_HOME="$scratch/avd" ANDROID_USER_HOME="$scratch/user"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
mkdir -p "$ANDROID_AVD_HOME" "$ANDROID_USER_HOME"
export ANDROID_SERIAL=emulator-5580
app=com.daemonzero.app
emulator_pid=
booted=false
signing_password=
adb="$ANDROID_HOME/platform-tools/adb"
timing_origin=$(android_clock_ms)
timing_file="$ANDROID_EVIDENCE_DIR/timings.tsv"
printf 'phase\tstart_ms\tend_ms\tduration_ms\n' > "$timing_file"

cleanup() {
  local result=$? can_remove_scratch=true
  trap - EXIT
  if [[ -f "$scratch/build.private.log" ]]; then
    # Redact before truncating or printing. The unfiltered log stays in the private run directory.
    sed -e "s/$signing_password/[redacted]/g" -e 's|[^[:space:]]*/emulator-test\.p12|[test keystore]|g' \
      "$scratch/build.private.log" | tail -c 1048576 > "$ANDROID_EVIDENCE_DIR/build.log" || { if (( result == 0 )); then result=1; fi; }
    rm -f -- "$scratch/build.private.log" || { if (( result == 0 )); then result=1; fi; }
  fi
  if (( result != 0 )); then
    for log in sdk-licenses sdk-install build androidx-core avd-create emulator android-errors; do
      if [[ -s "$ANDROID_EVIDENCE_DIR/$log.log" ]]; then
        printf '\n--- %s ---\n' "$log"
        tail -c 16384 "$ANDROID_EVIDENCE_DIR/$log.log"
      fi
    done
  fi
  if [[ -n "$emulator_pid" ]]; then
    if (( result != 0 )); then
      timeout 12s "$adb" -s "$ANDROID_SERIAL" exec-out screencap -p > "$ANDROID_EVIDENCE_DIR/failure.png" || :
    fi
    if ! android_shutdown_emulator "$emulator_pid" "$adb" "$ANDROID_SERIAL"; then
      echo 'Android emulator did not stop; leaving its isolated AVD for runner disposal.' >&2
      can_remove_scratch=false
      if (( result == 0 )); then result=1; fi
    fi
  fi
  # Diagnostics are individual bounded files, with the APK separately bounded before copying.
  for evidence in "$ANDROID_EVIDENCE_DIR"/*; do
    [[ -f "$evidence" && "$evidence" != *.apk ]] || continue
    if [[ "$(stat -c %s "$evidence")" -gt 4194304 ]]; then
      rm -f -- "$evidence"
      printf 'Evidence exceeded 4 MiB: %s\n' "${evidence##*/}" >&2
      if (( result == 0 )); then result=1; fi
    fi
  done
  if [[ "$can_remove_scratch" == true ]] && ! rm -rf -- "$scratch"; then
    echo 'Failed to remove isolated Android test files.' >&2
    if (( result == 0 )); then result=1; fi
  fi
  android_timing total "$timing_origin" || { if (( result == 0 )); then result=1; fi; }
  {
    printf '### Android timings (milliseconds)\n\n'
    printf '```text\n'
    cat "$timing_file"
    printf '```\n'
  } >> "${GITHUB_STEP_SUMMARY:-/dev/null}" || { if (( result == 0 )); then result=1; fi; }
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Same Google command-line tools release and checksum as scripts/bootstrap-android.sh.
phase_started=$(android_clock_ms)
tools_build=15859902
tools_sha=4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583
curl --fail --silent --show-error --location --retry 3 --retry-max-time 120 --max-time 90 \
  "https://dl.google.com/android/repository/commandlinetools-linux-${tools_build}_latest.zip" \
  -o "$scratch/tools.zip"
printf '%s  %s\n' "$tools_sha" "$scratch/tools.zip" | sha256sum --check
unzip -q "$scratch/tools.zip" -d "$scratch/tools"
tools_dir="$ANDROID_HOME/cmdline-tools/daemon-ci-$tools_build"
test ! -e "$tools_dir"
mv "$scratch/tools/cmdline-tools" "$tools_dir"
manager="$tools_dir/bin/sdkmanager"
android_timing sdk_download "$phase_started"
phase_started=$(android_clock_ms)
image='system-images;android-36;google_apis;x86_64'
platform=platforms/android-37.0
build_tools=build-tools/37.0.0
export JAVA_HOME="$(mise where java)"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
timeout 8m "$manager" --sdk_root="$ANDROID_HOME" --licenses < <(yes) > "$ANDROID_EVIDENCE_DIR/sdk-licenses.log" 2>&1
timeout 8m "$manager" --sdk_root="$ANDROID_HOME" \
  platform-tools emulator "${platform/\//;}" "${build_tools/\//;}" "$image" \
  > "$ANDROID_EVIDENCE_DIR/sdk-install.log" 2>&1
test -f "$ANDROID_HOME/${image//;/\/}/package.xml"
timeout 60s "$manager" --sdk_root="$ANDROID_HOME" --list_installed >> "$ANDROID_EVIDENCE_DIR/sdk-install.log" 2>&1
grep -Fq "$image" "$ANDROID_EVIDENCE_DIR/sdk-install.log"
android_timing sdk_install "$phase_started"

emulator="$ANDROID_HOME/emulator/emulator"
timeout 15s "$emulator" -accel-check | tee "$ANDROID_EVIDENCE_DIR/kvm.txt"
grep -qi 'KVM.*is installed and usable' "$ANDROID_EVIDENCE_DIR/kvm.txt"
{
  printf 'source=%s\nworkflow=%s\nattempt=%s\nrunner=%s\narchitecture=%s\n' \
    "$ANDROID_SOURCE_SHA" "${GITHUB_RUN_ID:-local}" "${GITHUB_RUN_ATTEMPT:-0}" "${RUNNER_OS:-Linux}" "$(uname -m)"
  printf 'commandline_tools_sha256=%s\n' "$tools_sha"
  uname -sr
  java -version
  node --version
  pnpm --version
  for sdk_package in "$platform" "$build_tools" emulator platform-tools "${image//;/\/}"; do
    printf '\n[%s]\n' "$sdk_package"
    cat "$ANDROID_HOME/$sdk_package/source.properties"
  done
} > "$ANDROID_EVIDENCE_DIR/build-metadata.txt" 2>&1

# The SDK-matched Expo template pins the generated shell script and wrapper JAR by archive checksum.
# Gradle's own official 9.4.1 distribution checksum is independently enforced on download.
phase_started=$(android_clock_ms)
# Same SDK major as `expo` in package.json (tests/expo-sdk-alignment.spec.ts; #809).
template_version=59.0.5
template_sha=9842d3feeb04db4daab744ab1f81446037b544908bd55b28e2c43f484b3a37a2
export DAEMON_ANDROID_TEMPLATE_ARCHIVE="$scratch/expo-template.tgz"
export DAEMON_ANDROID_GRADLE_VERSION=9.4.1
export DAEMON_ANDROID_GRADLE_SHA256=2ab2958f2a1e51120c326cad6f385153bb11ee93b3c216c5fccebfdfbb7ec6cb
export DAEMON_ANDROID_GRADLE_WRAPPER_SHA256=b3a875ddc1f044746e1b1a55f645584505f4a10438c1afea9f15e92a7c42ec13
curl --fail --silent --show-error --location --retry 3 --retry-max-time 30 --max-time 30 \
  "https://registry.npmjs.org/expo-template-bare-minimum/-/expo-template-bare-minimum-$template_version.tgz" \
  -o "$DAEMON_ANDROID_TEMPLATE_ARCHIVE"
printf '%s  %s\n' "$template_sha" "$DAEMON_ANDROID_TEMPLATE_ARCHIVE" | sha256sum --check
printf '\nexpo_template=%s\nexpo_template_sha256=%s\ngradle=%s\ngradle_sha256=%s\n' \
  "$template_version" "$template_sha" "$DAEMON_ANDROID_GRADLE_VERSION" "$DAEMON_ANDROID_GRADLE_SHA256" \
  >> "$ANDROID_EVIDENCE_DIR/build-metadata.txt"

android_timing expo_template "$phase_started"
phase_started=$(android_clock_ms)
# The download cache (#669) is restored by the workflow before this step; ANDROID_GRADLE_CACHE names the key it matched.
gradle_distribution="$(android_gradle_seed_wrapper "$DAEMON_ANDROID_GRADLE_VERSION" "$DAEMON_ANDROID_GRADLE_SHA256")"
printf 'gradle_download_cache=%s\ngradle_distribution=%s\n' "${ANDROID_GRADLE_CACHE:-none}" "$gradle_distribution" \
  >> "$ANDROID_EVIDENCE_DIR/build-metadata.txt"
android_timing gradle_distribution "$phase_started"
phase_started=$(android_clock_ms)

# The disposable credential reaches only this build. Nothing with private output is uploaded directly.
signing_password="$(openssl rand -hex 24)"
printf '::add-mask::%s\n' "$signing_password"
# Called in an `||` list, where errexit is off, so each step is joined with && to stop at the first failure.
build_release() {
  (
    export DAEMON_ANDROID_KEYSTORE="$scratch/emulator-test.p12"
    export DAEMON_ANDROID_STORE_PASSWORD="$signing_password"
    export DAEMON_ANDROID_KEY_PASSWORD="$DAEMON_ANDROID_STORE_PASSWORD"
    export DAEMON_ANDROID_KEY_ALIAS=disposable
    export DAEMON_ANDROID_EMULATOR_APK_ONLY=1
    keytool -genkeypair -noprompt -storetype PKCS12 -keystore "$DAEMON_ANDROID_KEYSTORE" \
      -storepass:env DAEMON_ANDROID_STORE_PASSWORD -keypass:env DAEMON_ANDROID_KEY_PASSWORD \
      -alias "$DAEMON_ANDROID_KEY_ALIAS" -dname 'CN=DAEMON ZERO TEST ONLY' -keyalg RSA -keysize 2048 -validity 7 &&
      timeout 22m make android-release
  ) >> "$scratch/build.private.log" 2>&1
}
build_status=0
build_release || build_status=$?
rm -f -- "$scratch/emulator-test.p12"
# One retry, only for the plugin portal failing to serve foojay-resolver-convention (#669: 4 of the last 100 runs).
# The generated native project is discarded so the retry starts from the same state; any other failure stands.
if (( build_status != 0 )) && android_plugin_portal_flake "$scratch/build.private.log"; then
  echo '::warning::Gradle plugin portal did not serve foojay-resolver-convention; retrying the native build once.'
  printf 'native_build_retry=plugin-portal\n' >> "$ANDROID_EVIDENCE_DIR/build-metadata.txt"
  printf '\n----- retry after the plugin-portal failure above -----\n' >> "$scratch/build.private.log"
  android_timing native_build_failed "$phase_started"
  rm -rf -- android
  android_plugin_portal_wait "$scratch/build.private.log" "$ANDROID_EVIDENCE_DIR/build-metadata.txt"
  build_status=0
  # --refresh-dependencies (#737) is kept, but #749 measured on Gradle 9.4.1 that a missed plugin marker is not cached
  # between runs: both hosted retries failed because the repositories still failed, which the back-off now probes.
  DAEMON_ANDROID_GRADLE_REFRESH=1 build_release || build_status=$?
  rm -f -- "$scratch/emulator-test.p12"
fi
if (( build_status != 0 )); then exit "$build_status"; fi
android_timing native_build "$phase_started"
# Gradle has exited (--no-daemon), so the cache a `main` run saves after this step holds downloads only.
android_gradle_cache_trim "$DAEMON_ANDROID_GRADLE_VERSION"
phase_started=$(android_clock_ms)

# The androidx.core the release resolved (#809), from the report build-android-release.sh wrote after the build: its AAR
# manifest brings DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION; the lane fails unless it is the version RELEASE.md pins.
cp android/app/build/androidx-core.txt "$ANDROID_EVIDENCE_DIR/androidx-core.log"
# A top-level assignment, so a missing report, a missing pin or a mismatch stops the lane under errexit.
androidx_core="$(android_androidx_core_check "$ANDROID_EVIDENCE_DIR/androidx-core.log" docs/RELEASE.md)"
printf 'androidx_core=%s\n' "$androidx_core" >> "$ANDROID_EVIDENCE_DIR/build-metadata.txt"
printf 'Resolved androidx.core:core (releaseRuntimeClasspath): %s\n' "$androidx_core"
printf -- '- Resolved androidx.core: `%s`\n' "$androidx_core" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

apk="$ANDROID_EVIDENCE_DIR/daemon-zero-test-release.apk"
built_apk=android/app/build/outputs/apk/release/app-release.apk
apk_bytes="$(stat -c %s "$built_apk")"
if (( apk_bytes > 134217728 )); then
  echo "Test APK exceeds 128 MiB ($apk_bytes bytes)." >&2
  exit 1
fi
cp "$built_apk" "$apk"
(cd "$ANDROID_EVIDENCE_DIR" && sha256sum daemon-zero-test-release.apk | tee apk.sha256)
"$ANDROID_HOME/$build_tools/apksigner" verify --verbose --print-certs "$apk" > "$ANDROID_EVIDENCE_DIR/apk-signing.txt"
grep -Fq 'CN=DAEMON ZERO TEST ONLY' "$ANDROID_EVIDENCE_DIR/apk-signing.txt"
"$ANDROID_HOME/$build_tools/aapt2" dump permissions "$apk" > "$ANDROID_EVIDENCE_DIR/apk-permissions.txt"
expected_permissions="$scratch/expected-permissions.txt"
printf '%s\n' android.permission.ACCESS_NETWORK_STATE android.permission.MODIFY_AUDIO_SETTINGS \
  android.permission.VIBRATE "$app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" | sort > "$expected_permissions"
# Reject any unrecognized uses-permission row before extracting the name.
awk -v quote="'" '
  /^[[:space:]]*uses-permission/ {
    expression = "^uses-permission(-sdk-[0-9]+)?: name=" quote "[A-Za-z0-9_.]+" quote "$"
    if ($0 !~ expression) { invalid = 1; next }
    split($0, fields, quote)
    print fields[2]
  }
  END { if (invalid) exit 1 }
' "$ANDROID_EVIDENCE_DIR/apk-permissions.txt" | sort -u > "$scratch/actual-permissions.txt"
diff -u "$expected_permissions" "$scratch/actual-permissions.txt"
"$ANDROID_HOME/$build_tools/aapt2" dump badging "$apk" > "$ANDROID_EVIDENCE_DIR/apk-badging.txt"
# Again on the final APK, after any retry rebuilt android/ (#753); build-android-release.sh checked its own copy.
android_check_apk_version "$ANDROID_EVIDENCE_DIR/apk-badging.txt" app.json | tee "$ANDROID_EVIDENCE_DIR/apk-version.txt"
grep -Fq "package: name='$app'" "$ANDROID_EVIDENCE_DIR/apk-badging.txt"
if grep -Fq application-debuggable "$ANDROID_EVIDENCE_DIR/apk-badging.txt"; then exit 1; fi
unzip -Z1 "$apk" > "$scratch/apk-entries.txt"
grep -Fxq assets/index.android.bundle "$scratch/apk-entries.txt"
grep -Fxq lib/x86_64/libhermesvm.so "$scratch/apk-entries.txt"
unzip -p "$apk" assets/index.android.bundle > "$scratch/index.android.bundle"
python3 -c 'import sys; assert open(sys.argv[1], "rb").read(8).hex() == "c61fbc03c103191f", "Expected Hermes bytecode"' "$scratch/index.android.bundle"
printf '%s\n' 'Hermes bytecode and x86_64 native library present' > "$ANDROID_EVIDENCE_DIR/bundled-js.txt"
# The shipped bytecode must not carry package.json (#806): unbounded markers, since Hermes packs overlapping strings.
# The result goes to the job log and the step summary as well as the evidence, which is kept for a day only.
bundle_status=0
bundle_result="$(android_check_bundle_manifest "$scratch/index.android.bundle" package.json 2>&1)" || bundle_status=$?
printf '%s\n' "$bundle_result" | tee -a "$ANDROID_EVIDENCE_DIR/bundled-js.txt"
printf '### Hermes bundle: package.json markers\n\n```text\n%s\n```\n' "$bundle_result" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
if (( bundle_status != 0 )); then exit 1; fi

android_timing apk_checks "$phase_started"
phase_started=$(android_clock_ms)
python3 -m venv "$scratch/driver"
timeout 2m "$scratch/driver/bin/python" -m pip --disable-pip-version-check install \
  --only-binary=:all: --require-hashes -r scripts/android-release-journey.requirements.txt
android_timing driver_setup "$phase_started"
phase_started=$(android_clock_ms)
# The AVD boots after the build, at normal priority (#737). #735 booted it at `nice -n 19` during the build: 3 of
# the 7 such hosted runs read for #737 met system ANR dialogs, after 171-208 s boots with up to 20 system ANRs before
# launch, against 1 of 44 sequential runs. The settle step and the Wait answer stay as the defence for that rare case.
name=daemon-zero-release-ci
printf 'no\n' | timeout 90s "$tools_dir/bin/avdmanager" create avd \
  --name "$name" --package "$image" --device pixel_7 > "$ANDROID_EVIDENCE_DIR/avd-create.log" 2>&1
android_timing avd_create "$phase_started"
phase_started=$(android_clock_ms)
setsid "$emulator" -avd "$name" -port 5580 -accel on -no-window -no-snapshot -no-audio \
  -gpu swiftshader_indirect > "$ANDROID_EVIDENCE_DIR/emulator.log" 2>&1 &
emulator_pid=$!
timeout 180s "$adb" -s "$ANDROID_SERIAL" wait-for-device
for attempt in {1..60}; do
  boot="$(timeout 5s "$adb" -s "$ANDROID_SERIAL" shell getprop sys.boot_completed | tr -d '\r' || :)"
  if [[ "$boot" == 1 ]] && timeout 5s "$adb" -s "$ANDROID_SERIAL" shell cmd package list packages > /dev/null; then booted=true; break; fi
  kill -0 "$emulator_pid"
  sleep 2
done
[[ "$booted" == true ]]
android_timing avd_boot "$phase_started"
phase_started=$(android_clock_ms)
timeout 15s "$adb" -s "$ANDROID_SERIAL" shell input keyevent 82
timeout 15s "$adb" -s "$ANDROID_SERIAL" shell getprop ro.build.fingerprint >> "$ANDROID_EVIDENCE_DIR/build-metadata.txt"
timeout 60s "$adb" -s "$ANDROID_SERIAL" install "$apk" | tee "$ANDROID_EVIDENCE_DIR/adb-install.txt"
# System ANRs raised while the emulator settled, before the buffers are cleared for the app's own checks (#737).
timeout 15s "$adb" -s "$ANDROID_SERIAL" logcat -d -b events -v threadtime -s am_anr:I > "$ANDROID_EVIDENCE_DIR/boot-anr.log"
timeout 15s "$adb" -s "$ANDROID_SERIAL" logcat -b crash -b events -c
android_timing apk_install "$phase_started"
phase_started=$(android_clock_ms)
journey_args=("$ANDROID_EVIDENCE_DIR")
if [[ "${ANDROID_FULL_JOURNEY:-0}" == 1 ]]; then
  timeout 90s pnpm exec tsx scripts/android-ending-fixture.ts > "$scratch/ending-fixture.json"
  journey_args+=(--ending-fixture "$scratch/ending-fixture.json")
fi
if [[ "${ANDROID_WARNING_REMEDIES:-0}" == 1 ]]; then
  timeout 90s pnpm exec tsx scripts/android-remedy-fixture.ts > "$scratch/remedy-fixtures.json"
  journey_args+=(--remedy-fixtures "$scratch/remedy-fixtures.json")
fi
journey_status=0
journey_timeout=(5m)
if [[ "${ANDROID_WARNING_REMEDIES:-0}" == 1 ]]; then
  # Prior physical matrix reached ~15m before three external arrivals and remaining recovery steps.
  journey_timeout=(--kill-after=30s 21m)
fi
timeout "${journey_timeout[@]}" "$scratch/driver/bin/python" scripts/android-release-journey.py "${journey_args[@]}" || journey_status=$?
if [[ "${ANDROID_WARNING_REMEDIES:-0}" == 1 ]] && (( journey_status != 0 )); then
  emulator_state=exited
  if kill -0 "$emulator_pid" 2>/dev/null; then emulator_state=running; fi
  adb_state=$(timeout 4s "$adb" -s "$ANDROID_SERIAL" get-state 2>/dev/null) || adb_state=unavailable
  printf 'Warning journey transport after failure: emulator=%s adb=%s\n' "$emulator_state" "$adb_state"
fi
# DEBUG:F and libc:F keep a native abort's signal, abort message and backtrace (#809: #793 logged only am_crash). Bionic
# sends every fatal-priority line, these included, to the crash buffer (docs/TESTING.md), so -b main is not needed.
timeout 15s "$adb" -s "$ANDROID_SERIAL" logcat -d -b crash -b events -v threadtime \
  -s AndroidRuntime:E DEBUG:F libc:F am_crash:I am_anr:I > "$ANDROID_EVIDENCE_DIR/android-errors.log"
android_timing journey "$phase_started"
android_faults=none
if grep -Eq 'Process: com\.daemonzero\.app,|am_(crash|anr).*com\.daemonzero\.app([, :]|$)' "$ANDROID_EVIDENCE_DIR/android-errors.log"; then
  android_faults=detected
  journey_status=1
  echo 'Android logged a crash or ANR for the release app.' >&2
fi
read -r apk_digest _ < "$ANDROID_EVIDENCE_DIR/apk.sha256"
if [[ -f "$ANDROID_EVIDENCE_DIR/journey.json" ]]; then
  report="$(jq -c '{
    status, settle, system_anrs: [(.system_anrs // [])[].processes[]],
    cycles: [.progress.initial.cycles, .progress.after_execute.cycles, .progress.restored.cycles],
    ending: (if .ending then {phase: .ending.imported.phase, title: .ending.title,
      restored_title: .ending.restored_title} else null end)
  }' "$ANDROID_EVIDENCE_DIR/journey.json")"
else
  report='{"status":"missing journey report"}'
fi
{
  printf '### Android release emulator\n\n'
  printf -- '- Source SHA: `%s`\n- APK SHA-256: `%s`\n- APK size: %s bytes\n' "$ANDROID_SOURCE_SHA" "$apk_digest" "$apk_bytes"
  printf -- '- %s\n' "$(< "$ANDROID_EVIDENCE_DIR/apk-version.txt")"
  printf -- '- App crashes/ANRs: %s\n- System ANRs before launch: %s\n- Journey: `%s`\n' "$android_faults" \
    "$(grep -c 'am_anr' "$ANDROID_EVIDENCE_DIR/boot-anr.log" || :)" "$report"
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
exit "$journey_status"
