#!/usr/bin/env bash
# Sourced by android-release-ci.sh. The caller owns the fresh emulator and ADB serial.

# /proc/uptime uses the runner's monotonic boot clock, with 10ms resolution.
android_clock_ms() {
  local uptime whole fraction
  read -r uptime _ < /proc/uptime
  whole=${uptime%.*}
  fraction=${uptime#*.}
  printf '%d\n' "$((10#$whole * 1000 + 10#$fraction * 10))"
}

android_timing() {
  local phase=$1 started=$2 finished
  finished=$(android_clock_ms)
  printf '%s\t%d\t%d\t%d\n' "$phase" \
    "$((started - timing_origin))" "$((finished - timing_origin))" "$((finished - started))" >> "$timing_file"
}

android_wait_for_boot() {
  local deadline boot attempt
  deadline=$(( $(android_clock_ms) + 180000 ))
  until timeout --foreground --kill-after=1s 5s "$adb" -s "$ANDROID_SERIAL" get-state > "$boot_probe_file" 2>/dev/null &&
    grep -qx device "$boot_probe_file"; do
    kill -0 "$emulator_pid" || return 1
    (( $(android_clock_ms) < deadline )) || return 1
    sleep 2
  done
  for ((attempt = 0; attempt < 60; attempt++)); do
    kill -0 "$emulator_pid" || return 1
    if timeout --foreground --kill-after=1s 5s "$adb" -s "$ANDROID_SERIAL" shell getprop sys.boot_completed > "$boot_probe_file" &&
      read -r boot < "$boot_probe_file" && [[ "${boot%$'\r'}" == 1 ]] &&
      timeout --foreground --kill-after=1s 5s "$adb" -s "$ANDROID_SERIAL" shell cmd package list packages >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# Start one private process group. Foreground-mode timeouts keep every probe in that
# group. The monitor handles TERM after Bash has reaped its foreground commands.
android_start_boot_monitor() {
  set -m
  (
    set +m
    trap 'exit 143' TERM
    boot_probe_file="$scratch/boot-probe.txt"
    started=$(android_clock_ms)
    boot_status=0
    android_wait_for_boot || boot_status=$?
    android_timing avd_boot "$started"
    exit "$boot_status"
  ) &
  boot_monitor_pid=$!
  set +m
}

android_stop_boot_monitor() {
  local attempt
  if [[ -n "$boot_monitor_pid" ]]; then
    kill -TERM -- "-$boot_monitor_pid" 2>/dev/null || :
    # Allow timeout to kill and reap a probe which ignored TERM before forcing the group down.
    for ((attempt = 0; attempt < 30; attempt++)); do
      kill -0 -- "-$boot_monitor_pid" 2>/dev/null || break
      sleep 0.1
    done
    kill -KILL -- "-$boot_monitor_pid" 2>/dev/null || :
    wait "$boot_monitor_pid" 2>/dev/null || :
  fi
}

android_join_boot() {
  local status=0
  wait "$boot_monitor_pid" || status=$?
  boot_monitor_pid=
  (( status == 0 )) && kill -0 "$emulator_pid"
}
