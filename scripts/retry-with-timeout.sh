#!/usr/bin/env bash
# Runs a command with a time limit per attempt, retrying a failed or timed-out attempt up to a fixed count (#669).
# CI wraps `playwright install --with-deps` in it: one apt download there took 647 s at 56 kB/s on main 8c3e515, against a
# median of 17 s, and a second attempt usually reaches a faster mirror. The command itself is unchanged.
#
# Usage: retry-with-timeout.sh <seconds per attempt> <attempts> <command> [args...]
# RETRY_BEFORE, if set, is a shell command run before each retry (never after the last attempt), bounded by
# RETRY_BEFORE_LIMIT seconds (default 300); CI sets it to scripts/apt-release-ci.sh.
# Exits 0 on the first attempt that succeeds, otherwise with the last attempt's status (124 for a timeout).
set -uo pipefail

if [[ $# -lt 3 || ! "$1" =~ ^[1-9][0-9]*$ || ! "$2" =~ ^[1-9][0-9]*$ ]]; then
  echo "usage: $0 <seconds per attempt> <attempts> <command> [args...]" >&2
  exit 2
fi
limit="$1"
attempts="$2"
shift 2
before_limit="${RETRY_BEFORE_LIMIT:-300}"

status=0
for ((attempt = 1; attempt <= attempts; attempt++)); do
  started=$SECONDS
  # GNU timeout signals the process group it runs in, so this user's processes stop, the command's children included.
  # It cannot signal processes running as another user: root processes started through sudo (Playwright's apt-get) are
  # the RETRY_BEFORE hook's to stop.
  timeout --kill-after=15 "$limit" "$@"
  status=$?
  [[ $status -eq 0 ]] && exit 0
  # 137 is also what a command killed by SIGKILL from elsewhere returns; only one that ran to the limit timed out.
  if [[ $status -eq 124 ]] || [[ $status -eq 137 && $((SECONDS - started)) -ge $limit ]]; then
    reason="timed out after ${limit} s"
  else
    reason="failed with status $status"
  fi
  echo "::warning::attempt $attempt of $attempts $reason: $*"
  if ((attempt < attempts)) && [[ -n "${RETRY_BEFORE:-}" ]]; then
    timeout --kill-after=10 "$before_limit" bash -c "$RETRY_BEFORE"
    before=$?
    [[ $before -eq 0 ]] || echo "::warning::before retry $((attempt + 1)), '$RETRY_BEFORE' exited with status $before; retrying anyway"
  fi
done
exit "$status"
