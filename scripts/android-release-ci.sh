#!/usr/bin/env bash
# Build and exercise a test-signed release on an isolated, standard GitHub-hosted x86_64 runner.
set -euo pipefail
: "${RUNNER_TEMP:?Run on a fresh hosted runner}"
: "${ANDROID_HOME:?Runner Android SDK location is required}"
: "${ANDROID_EVIDENCE_DIR:?Evidence directory is required}"
: "${ANDROID_SOURCE_SHA:?Exact source SHA is required}"
[[ "$(git rev-parse HEAD)" == "$ANDROID_SOURCE_SHA" ]]
[[ "$(uname -m)" == x86_64 && -c /dev/kvm ]]
# The ephemeral VM is exclusive to this job. Grant the job user access to the existing device.
sudo chown "$(id -u):$(id -g)" /dev/kvm
[[ -r /dev/kvm && -w /dev/kvm ]]

scratch="$(mktemp -d "$RUNNER_TEMP/daemon-android-XXXXXX")"
umask 077
export ANDROID_AVD_HOME="$scratch/avd" ANDROID_USER_HOME="$scratch/user"
mkdir -p "$ANDROID_AVD_HOME" "$ANDROID_USER_HOME"
export ANDROID_SERIAL=emulator-5580
app=com.daemonzero.app
emulator_pid=
adb="$ANDROID_HOME/platform-tools/adb"

cleanup() {
  local result=$?
  trap - EXIT
  if (( result != 0 )); then
    for log in sdk-licenses sdk-install build avd-create emulator android-errors; do
      if [[ -s "$ANDROID_EVIDENCE_DIR/$log.log" ]]; then
        printf '\n--- %s ---\n' "$log"
        tail -50 "$ANDROID_EVIDENCE_DIR/$log.log"
      fi
    done
  fi
  if [[ -n "$emulator_pid" ]]; then
    if (( result != 0 )); then
      timeout 12s "$adb" -s "$ANDROID_SERIAL" exec-out screencap -p > "$ANDROID_EVIDENCE_DIR/failure.png" || :
    fi
    timeout 12s "$adb" -s "$ANDROID_SERIAL" emu kill || :
    kill "$emulator_pid" 2>/dev/null || :
  fi
  rm -rf -- "$scratch"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Same Google command-line tools release and checksum as scripts/bootstrap-android.sh.
tools_build=15859902
tools_sha=4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583
curl --fail --silent --show-error --location --retry 3 --retry-max-time 120 --max-time 90 \
  "https://dl.google.com/android/repository/commandlinetools-linux-${tools_build}_latest.zip" \
  -o "$scratch/tools.zip"
printf '%s  %s\n' "$tools_sha" "$scratch/tools.zip" | sha256sum --check
unzip -q "$scratch/tools.zip" -d "$scratch/tools"
manager="$scratch/tools/cmdline-tools/bin/sdkmanager"
image='system-images;android-36;google_apis;x86_64'
platform=platforms/android-37.0
build_tools=build-tools/37.0.0
export JAVA_HOME="$(mise where java)"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
timeout 8m "$manager" --sdk_root="$ANDROID_HOME" --licenses < <(yes) > "$ANDROID_EVIDENCE_DIR/sdk-licenses.log" 2>&1
timeout 8m "$manager" --sdk_root="$ANDROID_HOME" \
  platform-tools emulator "${platform/\//;}" "${build_tools/\//;}" "$image" \
  > "$ANDROID_EVIDENCE_DIR/sdk-install.log" 2>&1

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

# Keep the disposable credential in a subshell and delete its keystore immediately after building.
(
  export DAEMON_ANDROID_KEYSTORE="$scratch/emulator-test.p12"
  export DAEMON_ANDROID_STORE_PASSWORD="$(openssl rand -hex 24)"
  export DAEMON_ANDROID_KEY_PASSWORD="$DAEMON_ANDROID_STORE_PASSWORD"
  export DAEMON_ANDROID_KEY_ALIAS=disposable
  keytool -genkeypair -noprompt -storetype PKCS12 -keystore "$DAEMON_ANDROID_KEYSTORE" \
    -storepass:env DAEMON_ANDROID_STORE_PASSWORD -keypass:env DAEMON_ANDROID_KEY_PASSWORD \
    -alias "$DAEMON_ANDROID_KEY_ALIAS" -dname 'CN=DAEMON ZERO TEST ONLY' -keyalg RSA -keysize 2048 -validity 7
  timeout 22m make android-release
) > "$ANDROID_EVIDENCE_DIR/build.log" 2>&1
rm -f -- "$scratch/emulator-test.p12"

apk="$ANDROID_EVIDENCE_DIR/daemon-zero-test-release.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$apk"
(cd "$ANDROID_EVIDENCE_DIR" && sha256sum daemon-zero-test-release.apk > apk.sha256)
"$ANDROID_HOME/$build_tools/apksigner" verify --verbose --print-certs "$apk" > "$ANDROID_EVIDENCE_DIR/apk-signing.txt"
grep -Fq 'CN=DAEMON ZERO TEST ONLY' "$ANDROID_EVIDENCE_DIR/apk-signing.txt"
"$ANDROID_HOME/$build_tools/aapt2" dump permissions "$apk" > "$ANDROID_EVIDENCE_DIR/apk-permissions.txt"
expected_permissions="$scratch/expected-permissions.txt"
printf '%s\n' android.permission.ACCESS_NETWORK_STATE android.permission.MODIFY_AUDIO_SETTINGS \
  android.permission.VIBRATE "$app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" | sort > "$expected_permissions"
sed -n "s/^uses-permission[^:]*: name='\([^']*\)'.*/\1/p" "$ANDROID_EVIDENCE_DIR/apk-permissions.txt" \
  | sort -u > "$scratch/actual-permissions.txt"
diff -u "$expected_permissions" "$scratch/actual-permissions.txt"
"$ANDROID_HOME/$build_tools/aapt2" dump badging "$apk" > "$ANDROID_EVIDENCE_DIR/apk-badging.txt"
grep -Fq "package: name='$app'" "$ANDROID_EVIDENCE_DIR/apk-badging.txt"
if grep -Fq application-debuggable "$ANDROID_EVIDENCE_DIR/apk-badging.txt"; then exit 1; fi
unzip -Z1 "$apk" > "$scratch/apk-entries.txt"
grep -Fxq assets/index.android.bundle "$scratch/apk-entries.txt"
grep -Fxq lib/x86_64/libhermesvm.so "$scratch/apk-entries.txt"
unzip -p "$apk" assets/index.android.bundle > "$scratch/index.android.bundle"
python3 -c 'import sys; assert open(sys.argv[1], "rb").read(8).hex() == "c61fbc03c103191f", "Expected Hermes bytecode"' "$scratch/index.android.bundle"
printf '%s\n' 'Hermes bytecode and x86_64 native library present' > "$ANDROID_EVIDENCE_DIR/bundled-js.txt"

python3 -m venv "$scratch/driver"
timeout 2m "$scratch/driver/bin/python" -m pip --disable-pip-version-check install \
  --only-binary=:all: --require-hashes -r scripts/android-release-journey.requirements.txt
name=daemon-zero-release-ci
printf 'no\n' | timeout 90s "$scratch/tools/cmdline-tools/bin/avdmanager" create avd \
  --name "$name" --package "$image" --device pixel_7 > "$ANDROID_EVIDENCE_DIR/avd-create.log" 2>&1
"$emulator" -avd "$name" -port 5580 -accel on -no-window -no-snapshot -no-audio \
  -gpu swiftshader_indirect > "$ANDROID_EVIDENCE_DIR/emulator.log" 2>&1 &
emulator_pid=$!
booted=false
timeout 180s "$adb" -s "$ANDROID_SERIAL" wait-for-device
for attempt in {1..60}; do
  boot="$(timeout 5s "$adb" -s "$ANDROID_SERIAL" shell getprop sys.boot_completed | tr -d '\r' || :)"
  if [[ "$boot" == 1 ]] && timeout 5s "$adb" -s "$ANDROID_SERIAL" shell cmd package list packages > /dev/null; then booted=true; break; fi
  kill -0 "$emulator_pid"
  sleep 2
done
[[ "$booted" == true ]]
timeout 15s "$adb" -s "$ANDROID_SERIAL" shell input keyevent 82
timeout 15s "$adb" -s "$ANDROID_SERIAL" shell getprop ro.build.fingerprint >> "$ANDROID_EVIDENCE_DIR/build-metadata.txt"
timeout 60s "$adb" -s "$ANDROID_SERIAL" install "$apk" | tee "$ANDROID_EVIDENCE_DIR/adb-install.txt"
timeout 15s "$adb" -s "$ANDROID_SERIAL" logcat -b crash -b events -c
journey_status=0
timeout 4m "$scratch/driver/bin/python" scripts/android-release-journey.py "$ANDROID_EVIDENCE_DIR" || journey_status=$?
timeout 15s "$adb" -s "$ANDROID_SERIAL" logcat -d -b crash -b events -v threadtime \
  -s AndroidRuntime:E am_crash:I am_anr:I > "$ANDROID_EVIDENCE_DIR/android-errors.log"
if grep -Eq 'Process: com\.daemonzero\.app,|am_(crash|anr).*com\.daemonzero\.app([, :]|$)' "$ANDROID_EVIDENCE_DIR/android-errors.log"; then
  echo 'Android logged a crash or ANR for the release app.' >&2
  exit 1
fi
exit "$journey_status"
