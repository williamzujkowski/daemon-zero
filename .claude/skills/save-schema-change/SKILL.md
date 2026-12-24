---
name: save-schema-change
description: Use when a daemon-zero change alters the saved GameState shape, bumps SCHEMA_VERSION, adds or would edit a migration, or changes shipped exchange ids (which trip the #688 fence). Covers the bump and migration, old-shape fixtures and tests, and the release rules for newer saves, burned versions and the 7-day wait. Use with implement-change.
---

# Change the save schema

Rules: AGENTS.md law 6 ("Saves are untrusted input"), ARCHITECTURE.md "How to extend"
("Change saved state") and "Legacy migration limits", RELEASE.md "Saves from a newer build
(#736)". Schema changes are sequenced, the second built on a `main` that holds the first
(docs/AGENT-WORKFLOW.md, "Keep serial").

## 0. Do you need a bump?

- Any change to what `GameStateSchema` (`src/engine/state.ts`) accepts or writes: **yes**.
- A new field that `reconcile` can derive on load with no shape change: usually no;
  ARCHITECTURE.md records several "No `SCHEMA_VERSION` step" cases with the reason. Say
  which in the PR and why the old shape still parses.
- Adding, retiring, renaming or reordering a shipped exchange id (`tests/fixtures/shipped-exchange-ids.json`):
  the first such change must bump (`tests/exchange-id-ledger.spec.ts`, the deferred fence
  in `tests/fixtures/exchange-id-fence.json`; the Ledger rule (#688) in DESIGN.md, "Open after slice 01"). Never edit
  the fence file. An id that shipped is never reused; prefer a new id to a rename.
- If the change also alters a reviewed design rule, run `design-change` first.

## 1. Check the release rules before you start

- **The first bump after the newer-save screen is v46 (#878), and it carries no #688 change.** The rules below speak of "#688's
  bump" as that first one; #878 waited out the 7 days and ran both checks. #688's own change may land at 46 or later: its
  fence asks for a version past 45, and every build that reads 46 has fix (a). Once 46 is on Pages, never roll back below it:
  fix forward (RELEASE.md, "Saves from a newer build (#736)").
- **Wait 7 days after the #745 fix reached Pages.** #688's deferred bump, the first bump after
  the newer-save screen, lands at least 7 days after the release that stops a running copy
  from writing over a save it did not write (#745, PR #783) first reached Pages, so cached
  pre-fix shells age out (maintainer decision on #783, comment 7799076946). This replaces the
  earlier wait of 7 days after #746 (`cfc2a8c`, first served 2026-12-16T04:46Z, deployment
  8589945110, lapsing 2026-12-23T04:46Z). #783 (`c704e22`) was first served at
  2026-12-17T08:20:52Z (deployment 8626054792), so the wait lapses no earlier than
  2026-12-24T08:20:52Z, as RELEASE.md, "Saves from a newer build (#736)", records.
  The wait narrows, but does not close, the case of an older tab still running.
- **Before it lands, check that no deploy in the wait rolled either release back.**
  `make pages-deployment` shows only the commit served now, so also list every `github-pages`
  deployment created since #783 merged and check each deployed commit: `c704e22` is an
  ancestor, and the code a revert would remove is still there
  (RELEASE.md, "Saves from a newer build (#736)", says why this start covers the wait and
  what the markers are):

  ```bash
  repo=repos/williamzujkowski/daemon-zero
  gh api --paginate "$repo/deployments?environment=github-pages&per_page=100" \
    --jq '.[] | select(.created_at >= "2026-12-17T08:08:08Z") | "\(.id) \(.sha)"' |
  while read -r id sha; do
    status=$(gh api "$repo/compare/c704e22...$sha" --jq '.status')
    kept=yes
    for guard in 'src/app/saveSlot.ts:throw new SaveYieldedError' 'src/app/storage.ts:instanceof SaveVersionError'; do
      gh api -H 'Accept: application/vnd.github.raw+json' "$repo/contents/${guard%%:*}?ref=$sha" | grep -qF "${guard#*:}" ||
        kept="no (${guard%%:*})"
    done
    printf '%s %s %s %s\n' "$id" "${sha:0:7}" "$status" "$kept"
  done
  ```

  Every line must end in `ahead yes` or `identical yes`. Anything else stops the bump.
  A rollback that dropped #783's fix restarts the wait: a deployment that reached `success`
  drops the fix if its line ends in `behind`, `diverged` or `no (src/app/saveSlot.ts)`, and the
  7 days count again from the earliest first `success` among deployments created after the last
  such drop whose lines pass (maintainer decision on #786, comment 7881502339).
  The check prints only the last missing marker, so a line ending in `no (src/app/storage.ts)`
  is also a drop of #783's fix when `fixkept` prints `fix dropped` for its commit.

  ```bash
  repo=repos/williamzujkowski/daemon-zero
  served() {
    gh api "$repo/deployments/$1" --jq '"\(.id) \(.sha[0:7]) created \(.created_at)"' &&
      gh api "$repo/deployments/$1/statuses?per_page=100" \
        --jq '[.[] | select(.state == "success")] | min_by(.created_at) | .created_at // "never served"'
  }
  fixkept() {
    if body=$(gh api -H 'Accept: application/vnd.github.raw+json' "$repo/contents/src/app/saveSlot.ts?ref=$1" 2>&1); then
      case $body in *'throw new SaveYieldedError'*) echo "$1 fix kept" ;; *) echo "$1 fix dropped" ;; esac
    else
      case $body in *'(HTTP 404)'*) echo "$1 fix dropped (no src/app/saveSlot.ts)" ;; *) echo "$1 error: $body" ;; esac
    fi
  }
  ```

  A restart is recorded in both files together, as RELEASE.md, "Saves from a newer build
  (#736)", says. Every other failure (`no (src/app/storage.ts)` with the fix kept, a failing
  deployment that never reached `success`, an error, or a missing line) still goes to the
  maintainer, who decides whether the wait starts again.
- **Then list every commit on `main` since `c704e22` that touched a save file (#842, #844).** The
  markers catch a revert, not every edit that weakens the guards. RELEASE.md says why this
  selects by ancestry and not by date:

  ```bash
  repo=repos/williamzujkowski/daemon-zero
  for path in src/app/saveSlot.ts src/app/storage.ts src/app/platform.ts; do
    gh api --paginate "$repo/commits?sha=main&path=$path&per_page=100" \
      --jq '.[] | "\(.sha) \(.commit.message | split("\n")[0])"' |
    while read -r sha subject; do
      status=$(gh api "$repo/compare/c704e22...$sha" --jq '.status')
      case $status in behind | identical) ;; *) printf '%s %s %s %s\n' "$path" "${sha:0:7}" "$status" "$subject" ;; esac
    done
  done
  ```

  It covers only `src/app/saveSlot.ts`, `src/app/storage.ts` and `src/app/platform.ts`.
  An edit to any other file falls outside this check (RELEASE.md names examples).
  Whoever lands #688 lists each line in the #688 PR. A commit not already reviewed as
  preserving the guards goes to the maintainer, who decides whether the bump waits.
- **A version that reached Pages and was reverted is burned.** A re-land takes the next
  number, with a migration. Read `git log -p -- src/engine/state.ts` and the issue history
  for burned or reserved numbers before picking yours.
- **Never roll back past the release that holds the newer-save screen, nor past the #745
  release (#783) that stops a running copy from writing over a save it did not write.**
- **Android: roll forward, never lower `SCHEMA_VERSION`** (RELEASE.md, "Native version codes
  (#753)"). Once a schema is in an APK listed in `release-versions.json`, a revert of its bump
  fails `tests/release-versions.spec.ts`; back the behaviour out with a forward change instead.
  A schema PR does not touch `versionCode`; the record PR after a release does.

## 2. Make the change

1. Bump `SCHEMA_VERSION` in `src/engine/state.ts` by one.
2. Add `MIGRATIONS[<old>]` in `src/engine/save.ts`, upgrading an old-version save to the
   new one. **Never edit an existing step**: players hold saves of every old version.
   Prefer a step that writes only its own fields, so it can be renumbered past a parallel
   bump unchanged. Put larger steps in their own module, as the existing `*Save.ts` files do.
3. Treat the old save as hostile: type-check every field you read, default what is
   missing, never trust counts or ids. Reconcile against content on load (drop ids content
   no longer has, clamp to caps), as `reconcile*` helpers do.
4. Loading still goes only through `deserialize()` / `importSave()`. The UI never builds a
   `GameState` by hand.
5. Keep storage keys byte for byte: `daemon-zero.save.v1`, `daemon-zero.save.corrupt-backup`,
   `daemon-zero.audio.v1` (RELEASE.md).

## 3. Tests

- **A fixture of the old shape**: a genuine codec output of the previous version, made
  from the parent commit with the public factory, a sim policy and fixed engine ticks,
  then `serialize`. Record its source commit, how it was made and its SHA-256 in
  `tests/fixtures/README.md`. Never hand-write or reuse old review output as a "genuine" save.
- **Migration test**: the fixture loads, gains the new fields with the intended values,
  keeps everything else, and round-trips (`serialize` then `deserialize` equal).
- **Older fixtures still load**: the chain from every earlier fixture reaches the new
  version (the existing `*-save.spec.ts` files do this; extend the one that fits).
- **Hostile inputs**: wrong types, missing fields, unknown ids, out-of-range values are
  refused or reconciled, never crash.
- **Newer saves**: a save with a version above the new `SCHEMA_VERSION` still gets the
  newer-save screen, not "damaged" (`tests/save-version-error.spec.ts`,
  `tests/app-newer-save.spec.ts`).
- Show each new test failing on the parent (fail-without evidence).

## 4. Pins and docs

- Sim specs that pin `finalState.schemaVersion` or whole-state hashes move: do that in its
  own labelled commit with the reason, and say so in the PR (see `content-balance-change`
  for re-pin commits).
- Update ARCHITECTURE.md "How to extend" (the version count and a line for your step),
  and any design doc that describes the saved fields.
- The PR checklist line "`GameState` changed? `SCHEMA_VERSION` bumped and a migration
  added" is ticked with the version numbers.

## 5. Review focus

Ask for a saves lens on one reviewer. Point them at the migration, the fixture's
provenance, the hostile cases and the release-rule checks in step 1.
