/** Android cleanup waits for live AVD writers before removing the directory. */
import { execFileSync } from 'node:child_process';
import { it } from 'vitest';

function checkShutdown(body: string): void {
  execFileSync('bash', ['-c', 'set -euo pipefail\nsource scripts/android-emulator-shutdown.sh\n' + body], {
    timeout: 12_000,
    stdio: 'pipe',
  });
}

it('preserves a late AVD write after the emulator launcher exits', () => {
  checkShutdown(`
    scratch=$(mktemp -d)
    trap 'rm -rf "$scratch"' EXIT
    export scratch
    mkdir "$scratch/avd"
    setsid bash -c '
      (sleep 0.2; echo finished > "$scratch/avd/late-file") &
      exit 0
    ' &
    emulator_pid=$!
    wait "$emulator_pid"
    android_shutdown_emulator "$emulator_pid" /bin/true emulator-5580
    test "$(cat "$scratch/avd/late-file")" = finished
    rm -rf -- "$scratch/avd"
  `);
});

it('escalates to KILL and stops an emulator that ignores TERM', () => {
  checkShutdown(`
    scratch=$(mktemp -d)
    trap 'rm -rf "$scratch"' EXIT
    export scratch
    setsid bash -c '
      trap "" TERM
      : > "$scratch/ready"
      while :; do sleep 0.1; done
    ' &
    emulator_pid=$!
    for ((attempt = 0; attempt < 100; attempt++)); do
      [[ -f "$scratch/ready" ]] && break
      sleep 0.01
    done
    test -f "$scratch/ready"
    android_shutdown_emulator "$emulator_pid" /bin/false emulator-5580
    android_emulator_stopped "$emulator_pid"
  `);
}, 15_000);

it('fails closed when a live writer remains and the process snapshot fails', () => {
  checkShutdown(`
    scratch=$(mktemp -d)
    export scratch
    setsid bash -c '
      (echo "$BASHPID" > "$scratch/writer"; exec sleep 30) &
      exit 0
    ' &
    emulator_pid=$!
    trap 'kill -KILL -- "-$emulator_pid" 2>/dev/null || :; rm -rf "$scratch"' EXIT
    wait "$emulator_pid"
    for ((attempt = 0; attempt < 100; attempt++)); do
      [[ -s "$scratch/writer" ]] && break
      sleep 0.01
    done
    read -r writer_pid < "$scratch/writer"
    kill -0 "$writer_pid"
    ps() { return 2; }
    if android_emulator_stopped "$emulator_pid"; then exit 1; fi
    sleep() { :; }
    if android_shutdown_emulator "$emulator_pid" /bin/false emulator-5580; then exit 1; fi
  `);
});
