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
