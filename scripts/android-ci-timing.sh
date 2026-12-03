#!/usr/bin/env bash
# Sourced by the Android workflow and release script for monotonic timing evidence.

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
