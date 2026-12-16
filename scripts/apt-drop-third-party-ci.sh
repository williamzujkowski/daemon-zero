#!/usr/bin/env bash
# Takes the hosted runner's own third-party apt sources out of apt's view before CI runs apt (#669, #744). Playwright's
# `install --with-deps` runs `apt-get update`, which fails on any source it cannot fetch: on main f13be41 the image's
# packages.microsoft.com source answered 403 and failed the install twice, though nothing CI installs comes from it.
#
# A source file under sources.list.d is moved to a directory apt does not read when every host it names is one of HOSTS.
# Files are found by content, not name. A file that also names another host (an Ubuntu archive) stays, with a warning, so
# Ubuntu's own archives are never dropped and their failures still fail apt-get. /etc/apt/sources.list is not touched.
#
# The APT_DROP_* variables exist for tests/apt-drop-third-party-ci.spec.ts, which runs it without root on a scratch tree.
set -euo pipefail

SUDO="${APT_DROP_SUDO-sudo}"
PARTS="${APT_DROP_PARTS-/etc/apt/sources.list.d}"
AWAY="${APT_DROP_AWAY-/etc/apt/sources.list.d.ci-dropped}"
HOSTS="${APT_DROP_HOSTS-packages.microsoft.com}"

# Word splitting is wanted: an empty SUDO runs the command as the current user.
# shellcheck disable=SC2086
as_root() { $SUDO "$@"; }

# The hosts of the http(s) URIs on a file's lines that are not comments, one per line. `mirror+file:` and `cdrom:` URIs
# name no host and are not listed, so a file of those alone is never dropped.
hosts_of() { grep -v '^[[:space:]]*#' "$1" | grep -oE 'https?://[^/[:space:]]+' | sed -E 's#^https?://##; s#^[^@]*@##; s#:[0-9]+$##' | sort -u || true; }

if [[ ! -d "$PARTS" ]]; then
  echo "apt-drop: no $PARTS, nothing to drop"
  exit 0
fi
dropped=0
shopt -s nullglob
for file in "$PARTS"/*.list "$PARTS"/*.sources; do
  named="$(hosts_of "$file")"
  [[ -n "$named" ]] || continue
  others="$(grep -vxF -f <(tr ' ' '\n' <<<"$HOSTS" | grep .) <<<"$named" || true)"
  if [[ "$others" == "$named" ]]; then continue; fi
  if [[ -n "$others" ]]; then
    echo "::warning::apt-drop: $file names $(tr '\n' ' ' <<<"$named")and is left in place: it also names a host not in '$HOSTS'"
    continue
  fi
  as_root mkdir -p "$AWAY"
  as_root mv -- "$file" "$AWAY/"
  echo "apt-drop: moved $file to $AWAY ($(tr '\n' ' ' <<<"$named" | sed 's/ $//'))"
  dropped=$((dropped + 1))
done
echo "apt-drop: $dropped source file(s) dropped for this job"
