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
  until timeout 5s "$adb" -s "$ANDROID_SERIAL" get-state 2>/dev/null | grep -qx device; do
    kill -0 "$emulator_pid" || return 1
    (( $(android_clock_ms) < deadline )) || return 1
    sleep 2
  done
  for ((attempt = 0; attempt < 60; attempt++)); do
    kill -0 "$emulator_pid" || return 1
    boot="$(timeout 5s "$adb" -s "$ANDROID_SERIAL" shell getprop sys.boot_completed | tr -d '\r' || :)"
    if [[ "$boot" == 1 ]] && timeout 5s "$adb" -s "$ANDROID_SERIAL" shell cmd package list packages >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

android_stop_boot_monitor() {
  if [[ -n "$boot_monitor_pid" ]]; then
    kill "$boot_monitor_pid" 2>/dev/null || :
    wait "$boot_monitor_pid" 2>/dev/null || :
  fi
}

android_join_boot() {
  local status=0
  wait "$boot_monitor_pid" || status=$?
  boot_monitor_pid=
  (( status == 0 )) && kill -0 "$emulator_pid"
}
