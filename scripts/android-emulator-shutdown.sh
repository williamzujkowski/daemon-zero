#!/usr/bin/env bash
# The CI caller starts the emulator with setsid and owns the direct child PID.

android_emulator_stopped() {
  local pid=$1
  # Also check the private session: the launcher can exit before its AVD writer.
  ! kill -0 "$pid" 2>/dev/null &&
    ! ps -s "$pid" -o stat= | grep '^[[:space:]]*[^Z[:space:]]' >/dev/null
}

android_await_emulator_exit() {
  local pid=$1 attempt
  for ((attempt = 0; attempt < 30; attempt++)); do
    android_emulator_stopped "$pid" && return 0
    sleep 0.1
  done
  android_emulator_stopped "$pid"
}

android_shutdown_emulator() {
  local pid=$1 adb=$2 serial=$3
  timeout --kill-after=1s 12s "$adb" -s "$serial" emu kill || :
  if ! android_await_emulator_exit "$pid"; then
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || :
    if ! android_await_emulator_exit "$pid"; then
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || :
      android_await_emulator_exit "$pid" || return 1
    fi
  fi
  # Exit status reflects the chosen shutdown signal and is not the journey result.
  wait "$pid" 2>/dev/null || :
}
