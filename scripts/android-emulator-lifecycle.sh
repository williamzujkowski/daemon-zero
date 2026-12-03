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

# Without job control, the setsid process is not a process-group leader and execs
# the new shell directly. The PID we wait for is also the private group ID.
android_start_boot_monitor() {
  rm -f -- "$scratch/boot-monitor-ready"
  set +m
  setsid bash "${BASH_SOURCE[0]}" "$scratch" "$adb" "$ANDROID_SERIAL" \
    "$emulator_pid" "$timing_origin" "$timing_file" &
  boot_monitor_pid=$!
}

android_stop_boot_monitor() {
  local attempt
  if [[ -n "$boot_monitor_pid" ]]; then
    # Never send TERM before the private session and its cleanup handler are ready.
    for ((attempt = 0; attempt < 150; attempt++)); do
      [[ -f "$scratch/boot-monitor-ready" ]] && break
      kill -0 "$boot_monitor_pid" 2>/dev/null || break
      sleep 0.02
    done
    if [[ -f "$scratch/boot-monitor-ready" ]]; then
      kill -TERM -- "-$boot_monitor_pid" 2>/dev/null || :
    else
      # No probes could have started without publishing readiness.
      kill -KILL "$boot_monitor_pid" 2>/dev/null || :
    fi
    # Allow timeout to kill and reap a probe which ignored TERM before forcing the group down.
    for ((attempt = 0; attempt < 150; attempt++)); do
      kill -0 -- "-$boot_monitor_pid" 2>/dev/null || break
      sleep 0.02
    done
    if kill -0 -- "-$boot_monitor_pid" 2>/dev/null; then
      kill -KILL -- "-$boot_monitor_pid" 2>/dev/null || :
    fi
    wait "$boot_monitor_pid" 2>/dev/null || :
  fi
}

android_join_boot() {
  local status=0
  wait "$boot_monitor_pid" || status=$?
  boot_monitor_pid=
  (( status == 0 )) && kill -0 "$emulator_pid"
}


# A fresh Bash process cannot inherit the caller's EXIT action.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  set -euo pipefail
  scratch=$1 adb=$2 ANDROID_SERIAL=$3 emulator_pid=$4 timing_origin=$5 timing_file=$6
  trap 'exit 143' TERM
  boot_probe_file="$scratch/boot-probe.txt"
  : > "$scratch/boot-monitor-ready"
  started=$(android_clock_ms)
  boot_status=0
  android_wait_for_boot || boot_status=$?
  android_timing avd_boot "$started"
  exit "$boot_status"
fi
