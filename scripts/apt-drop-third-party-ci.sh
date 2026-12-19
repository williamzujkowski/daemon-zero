#!/usr/bin/env bash
# Takes the hosted runner's own third-party apt sources out of apt's view before CI runs apt (#669, #744). Playwright's
# `install --with-deps` runs `apt-get update`, which fails on any source it cannot fetch: on main f13be41 the image's
# packages.microsoft.com source answered 403 and failed the install twice, though nothing CI installs comes from it.
#
# A source file under sources.list.d is moved to a directory apt does not read when every URI on its lines is http(s)
# on one of HOSTS. Files are found by content, not name. A file that also names another host (an Ubuntu archive), holds
# a URI in any other scheme (mirror://, ftp://, mirror+file:, cdrom:, tor+https://), or cannot be read stays, so
# Ubuntu's own archives are never dropped and their failures still fail apt-get (#756). /etc/apt/sources.list is not
# touched. Schemes and hosts are compared without case, as apt and DNS compare them.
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

# The URIs on the lines of a file's text that are not comments: every word of the form scheme:rest, bare or in double
# quotes, which apt also accepts (`deb "http://archive.ubuntu.com/ubuntu" noble main`; #758 review B1). A URI in single
# quotes or glued to an option list's `]` is read too (#759): apt 2.8.4 rejects both lines, but read, such a URI counts
# like any other, so an Ubuntu one keeps its file. A URI ends at a blank or a quote. Option lists ([signed-by=...]) and deb822 field names (`URIs: `) never
# take that form. The text is already read, so grep's only non-zero status here is 1, for no URI at all.
uris_of() {
  grep -v '^[[:space:]]*#' <<<"$1" | grep -oE "(^|[]\"'[:space:]])[A-Za-z][A-Za-z0-9+.-]*:[^\"'[:space:]]+" |
    sed -E "s/^[]\"'[:space:]]+//" || :
}

# Splits URIs into the hosts of the http(s) ones ("host <name>") and the scheme of every other one ("scheme <name>"),
# both lower-cased. An http(s) URI without a host counts as another scheme, so it keeps the file.
classify() {
  local uri scheme host
  while IFS= read -r uri; do
    [[ -n "$uri" ]] || continue
    scheme="$(tr '[:upper:]' '[:lower:]' <<<"${uri%%:*}")"
    host="$(sed -nE 's#^[^:]+://([^/]+).*#\1#p' <<<"$uri" | sed -E 's#^[^@]*@##; s#:[0-9]+$##' | tr '[:upper:]' '[:lower:]')"
    if [[ ( "$scheme" == http || "$scheme" == https ) && -n "$host" ]]; then echo "host $host"; else echo "scheme $scheme"; fi
  done <<<"$1"
}

# A list on one line, space-separated.
words() { tr '\n' ' ' <<<"$1" | sed 's/ *$//'; }

if [[ ! -d "$PARTS" ]]; then
  echo "apt-drop: no $PARTS, nothing to drop"
  exit 0
fi
ours="$(tr ' ' '\n' <<<"$HOSTS" | grep . | tr '[:upper:]' '[:lower:]')"
dropped=0
shopt -s nullglob
for file in "$PARTS"/*.list "$PARTS"/*.sources; do
  # A file that cannot be read is kept, and said so: apt will report on it itself.
  if ! text="$(cat -- "$file")"; then
    echo "::warning::apt-drop: could not read $file; it is left in place"
    continue
  fi
  kinds="$(classify "$(uris_of "$text")" | sort -u)"
  named="$(sed -n 's/^host //p' <<<"$kinds")"
  schemes="$(sed -n 's/^scheme //p' <<<"$kinds")"
  [[ -n "$named" ]] || continue
  others="$(grep -vxF -f <(cat <<<"$ours") <<<"$named" || :)"
  # Names none of HOSTS: not this script's business.
  if [[ "$others" == "$named" ]]; then continue; fi
  if [[ -n "$others" || -n "$schemes" ]]; then
    echo "::warning::apt-drop: $file names $(words "$named") and is left in place: it also has" \
      "${others:+hosts not in '$HOSTS' ($(words "$others"))}${others:+${schemes:+ and }}${schemes:+URIs in another scheme ($(words "$schemes"))}"
    continue
  fi
  as_root mkdir -p "$AWAY"
  as_root mv -- "$file" "$AWAY/"
  echo "apt-drop: moved $file to $AWAY ($(words "$named"))"
  dropped=$((dropped + 1))
done
echo "apt-drop: $dropped source file(s) dropped for this job"
