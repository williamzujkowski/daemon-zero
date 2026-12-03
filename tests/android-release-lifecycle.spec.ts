/** Failures in the native lane must stop installation and its background monitor. */
import { execFileSync } from 'node:child_process';
import { describe, it } from 'vitest';

function checkBash(body: string): void {
  execFileSync('bash', ['-c', 'set -euo pipefail\nsource scripts/android-emulator-lifecycle.sh\n' + body], {
    timeout: 5_000,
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
      timeout() { shift; "$@"; }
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

  it('stops the boot monitor and skips install if compilation fails', () => {
    checkBash(`
      set +e
      bash -c '
        set -euo pipefail
        source scripts/android-emulator-lifecycle.sh
        cleanup() {
          status=$?
          android_stop_boot_monitor
          if kill -0 "$boot_monitor_pid" 2>/dev/null; then exit 1; fi
          exit "$status"
        }
        trap cleanup EXIT
        sleep 30 &
        boot_monitor_pid=$!
        (exit 42)
        echo "unexpected install"
      '
      status=$?
      set -e
      test "$status" -eq 42
    `);
  });

  it('terminates and reaps the boot monitor in cleanup', () => {
    checkBash(`
      sleep 30 &
      boot_monitor_pid=$!
      android_stop_boot_monitor
      if kill -0 "$boot_monitor_pid" 2>/dev/null; then exit 1; fi
    `);
  });
});
