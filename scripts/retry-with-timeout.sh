#!/usr/bin/env bash
# Runs a command with a time limit per attempt, retrying a failed or timed-out attempt up to a fixed count (#669).
# CI wraps `playwright install --with-deps` in it: one apt download there took 647 s at 56 kB/s on main 8c3e515, against a
# median of 17 s, and a second attempt usually reaches a faster mirror. The command itself is unchanged.
#
# Usage: retry-with-timeout.sh <seconds per attempt> <attempts> <command> [args...]
# Exits 0 on the first attempt that succeeds, otherwise with the last attempt's status (124 for a timeout).
set -uo pipefail

if [[ $# -lt 3 || ! "$1" =~ ^[1-9][0-9]*$ || ! "$2" =~ ^[1-9][0-9]*$ ]]; then
  echo "usage: $0 <seconds per attempt> <attempts> <command> [args...]" >&2
  exit 2
fi
limit="$1"
attempts="$2"
shift 2

status=0
for ((attempt = 1; attempt <= attempts; attempt++)); do
  # GNU timeout signals the command's whole process group (sudo and apt-get included), then kills it if it lingers.
  timeout --kill-after=15 "$limit" "$@"
  status=$?
  [[ $status -eq 0 ]] && exit 0
  if [[ $status -eq 124 || $status -eq 137 ]]; then reason="timed out after ${limit} s"; else reason="failed with status $status"; fi
  echo "::warning::attempt $attempt of $attempts $reason: $*"
  if ((attempt < attempts)) && [[ -n "${RETRY_BEFORE:-}" ]]; then bash -c "$RETRY_BEFORE" || true; fi
done
exit "$status"
