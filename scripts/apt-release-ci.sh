#!/usr/bin/env bash
# Frees apt and dpkg after a timed-out `playwright install --with-deps`, so CI's one retry can take their locks (#669; SS1's
# blocker on #734). Playwright runs `sudo -- sh -c "apt-get update && apt-get install ..."`. timeout(1) runs as the runner
# user and cannot signal those root processes, sudo relays its TERM only to `sh -c`, and dash does not exec the last command
# of an && list, so apt-get outlives the attempt and keeps apt's locks. This stops what is left, as root, waits for the locks
# to be released, then finishes any package configuration the kill interrupted. Each step has its own bound.
#
# The APT_RELEASE_* variables exist for tests/apt-release-ci.spec.ts, which runs it without root on scratch processes.
set -uo pipefail

SUDO="${APT_RELEASE_SUDO-sudo}"
NAMES="${APT_RELEASE_NAMES-apt-get|apt|dpkg}"
LOCKS="${APT_RELEASE_LOCKS-/var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/cache/apt/archives/lock /var/lib/apt/lists/lock}"
GRACE="${APT_RELEASE_GRACE-15}"
LOCK_WAIT="${APT_RELEASE_LOCK_WAIT-60}"
CONFIGURE="${APT_RELEASE_CONFIGURE-dpkg --configure -a}"
CONFIGURE_LIMIT="${APT_RELEASE_CONFIGURE_LIMIT-120}"

# Word splitting is wanted: an empty SUDO runs the command as the current user.
# shellcheck disable=SC2086
as_root() { $SUDO "$@"; }

# Whether a process named exactly one of NAMES is alive. Zombies are dead and hold no lock, so they do not count.
alive() { ps -eo stat=,comm= | awk -v re="^(${NAMES})\$" '$1 !~ /^Z/ && $2 ~ re { found = 1 } END { exit !found }'; }

# Polls `$@` once a second until it fails or `limit` seconds pass; succeeds only if it stopped holding in time.
wait_until_clear() {
  local limit="$1"; shift
  local deadline=$((SECONDS + limit))
  while "$@"; do
    ((SECONDS >= deadline)) && return 1
    sleep 1
  done
}

if alive; then
  echo "apt-release: stopping leftover apt and dpkg processes ($NAMES)"
  as_root pkill -TERM -x "$NAMES"
  if ! wait_until_clear "$GRACE" alive; then
    echo "::warning::apt-release: still running after ${GRACE} s, sending KILL"
    as_root pkill -KILL -x "$NAMES"
    wait_until_clear 5 alive || { echo "::error::apt-release: could not stop $NAMES"; exit 1; }
  fi
fi

# A dead process holds no lock, but another root apt user (an image's own updater) can. fuser succeeds while any process
# has one of the lock files open.
# shellcheck disable=SC2086
locked() { as_root fuser $LOCKS >/dev/null 2>&1; }
if command -v fuser >/dev/null; then
  wait_until_clear "$LOCK_WAIT" locked || { echo "::error::apt-release: apt or dpkg locks still held after ${LOCK_WAIT} s"; exit 1; }
else
  echo "::warning::apt-release: fuser not found, so the locks were not checked"
fi

# shellcheck disable=SC2086
as_root timeout --kill-after=10 "$CONFIGURE_LIMIT" $CONFIGURE
status=$?
[[ $status -eq 0 ]] || echo "::error::apt-release: '$CONFIGURE' failed with status $status"
exit "$status"
