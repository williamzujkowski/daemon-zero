/** Failures in the native lane must stop installation and its background monitor. */
import { execFileSync } from 'node:child_process';
import { describe, it } from 'vitest';

function checkBash(body: string, timeout = 5_000): void {
  execFileSync('bash', ['-c', 'set -euo pipefail\nsource scripts/android-emulator-lifecycle.sh\n' + body], {
    timeout,
    stdio: 'pipe',
  });
}

describe('Android release emulator lifecycle', () => {
  it('rejects failed boot and death after readiness', () => {
    checkBash(`
      emulator_pid=$$
      (exit 12) &
      boot_monitor_pid=$!
      if android_join_boot; then exit 1; fi
      test -z "$boot_monitor_pid"

      (exit 0) &
      emulator_pid=$!
      wait "$emulator_pid"
      (exit 0) &
      boot_monitor_pid=$!
      if android_join_boot; then exit 1; fi

      emulator_pid=$$
      (exit 0) &
      boot_monitor_pid=$!
      android_join_boot
    `);
  });

  it('requires boot completion and a responding package manager', () => {
    checkBash(`
      emulator_pid=$$
      ANDROID_SERIAL=emulator-5580
      adb=mock_adb
      boot_probe_file=$(mktemp)
      trap 'rm -f "$boot_probe_file"' EXIT
      timeout() { shift 3; "$@"; }
      sleep() { :; }
      mock_adb() {
        [[ "$1" == -s && "$2" == emulator-5580 ]] || return 3
        case "$3 \${4:-}" in
          'get-state ') echo device ;;
          'shell getprop') echo 1 ;;
          'shell cmd') return "$manager_status" ;;
          *) return 5 ;;
        esac
      }
      manager_status=1
      if android_wait_for_boot; then exit 1; fi
      manager_status=0
      android_wait_for_boot
    `);
  });

  it('never runs the parent EXIT trap when cancelled during monitor startup', () => {
    checkBash(`
      scratch=$(mktemp -d)
      parent_pid=$BASHPID
      cleanup() {
        if [[ "$BASHPID" != "$parent_pid" ]]; then
          echo child >> "$scratch/inherited-cleanup"
          return
        fi
        rm -rf "$scratch"
      }
      trap cleanup EXIT
      emulator_pid=$$
      ANDROID_SERIAL=emulator-5580
      adb=false
      timing_origin=$(android_clock_ms)
      timing_file="$scratch/timings"
      for ((iteration = 0; iteration < 40; iteration++)); do
        android_start_boot_monitor
        android_stop_boot_monitor
        test ! -e "$scratch/inherited-cleanup"
      done
    `, 8_000);
  }, 10_000);

  it.each(['get-state', 'shell'])('stops a real blocking %s helper when compilation fails', (probe) => {
    checkBash(`
      scratch=$(mktemp -d)
      trap 'rm -rf "$scratch"' EXIT
      export PROBE_PID="$scratch/probe.pid"
      export BLOCK_PROBE=${probe}
      adb="$scratch/adb"
      cat > "$adb" <<'MOCK'
#!/bin/bash
if [[ "$3" == "$BLOCK_PROBE" ]]; then
  trap '' TERM
  printf '%s\n' "$BASHPID" > "$PROBE_PID"
  while :; do :; done
fi
echo device
MOCK
      chmod +x "$adb"
      timing_origin=$(android_clock_ms)
      timing_file="$scratch/timings"
      emulator_pid=$$
      ANDROID_SERIAL=emulator-5580
      android_start_boot_monitor
      for ((attempt = 0; attempt < 100; attempt++)); do
        [[ -s "$PROBE_PID" ]] && break
        sleep 0.01
      done
      read -r probe_pid < "$PROBE_PID"
      if (exit 42); then exit 1; else status=$?; fi
      android_stop_boot_monitor
      if kill -0 "$probe_pid" 2>/dev/null || kill -0 -- "-$boot_monitor_pid" 2>/dev/null; then
        exit 1
      fi
      test "$status" -eq 42
    `);
  });
});
