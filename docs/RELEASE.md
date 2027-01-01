# Release procedure

v0.2.0-rc.1 includes gameplay phases 0–5, epistemic manipulation, swarm cohorts,
post-orbital endings and Lineage. Production signing and store
submission are aspirational per the maintainer; local qualification uses a
separate **test-only** signing key, never a debug-key fallback.

## Verify and export

```bash
mise exec -- make setup
mise exec -- make verify-full
mise exec -- make e2e
mise exec -- make sbom
mise exec -- make build-web
```

The static web export is `dist/`; serve its files from an HTTPS host. There is no
backend or runtime API configuration. Keep the origin stable to retain browser
saves. `tests/production-export.spec.ts` freshly exports web and native JavaScript
(`expo export --platform all --no-bytecode`) and rejects the development hook/drawer markers in every chunk. It also
checks that every id of the Earned Access pack ships in the web, android and ios exports, that no chunk
names the retired preview overlay's sentinel, and that no file of that export carries `package.json`
(its scripts, dependency pins or `packageManager` pin as key-value pairs, and each `tsx scripts/…` command on
its own, which still shows if a bundler inlines the manifest as an escaped string; `tests/manifest-strings.ts`, #787, #801).
The `package.json` check reads every file the export emits, whatever its name or folder: the JavaScript chunks,
`index.html`, `metadata.json`, `manifest.webmanifest` and anything else copied from `public/` to the export root, so
a manifest copied into `public/` fails it too (#806). Text files are read as UTF-8. A file that holds a NUL byte or is
not valid UTF-8 (the images and audio) counts as binary and is read byte for byte as Latin-1, so an ASCII marker in it
still matches (a copy with one stray byte fails too); the spec also fails if a `.js`, `.json`, `.html`, `.css`, `.map`,
`.txt` or `.webmanifest` file is ever classed as binary. Known limits: a copy that was encoded first is not detected,
because its bytes no longer hold the markers: compressed (`.gz`, `.br`, `.zst`), base64 or UTF-16. Nor does the check
read the offline files `make build-web` adds after the export (`scripts/prepare-web-offline.ts`), or the Hermes
bytecode of the native builds (see "Local Android release").

### One content composition

Since #233 every build ships the same content: the original game plus the Earned Access pack
(`src/content/data/earned-access.json`), composed in `src/content/production.ts`. The preview
channel that carried the route before its release (#205, nexus votes `metro-content-alias`
vote-1794924364010-e91diez and `local-ci-preview-in-verify` vote-1794924668784-7v1q790) was removed
by the release PR #301 (merged as `8f0b949`), as decided by Nexus vote dz13a,
`remove-dead-preview-machinery`, 7/7, thresholdMet true (`vote-1795035929741-dezdlho`; see
WORLD-REMEMBERS.md, "Preview machinery after release").
Release rules:

- Never ship a preview overlay or a second composition. There is no `metro.config.js`, no
  `src/content/preview/` and no `DAEMON_CONTENT_CHANNEL`; `tests/release-config.spec.ts` fails
  if any of them, or a `build-preview`, `e2e-preview` or `dist-preview` reference, appears in
  `eas.json`, the release script, app config, `package.json`, the Makefile or CI.
- The EAS profile named `preview` is an internal Android APK of **production** content. It
  has nothing to do with the retired preview content channel.
- Saves stay where they were: `daemon-zero.save.v1`, `daemon-zero.save.corrupt-backup` and
  `daemon-zero.audio.v1`, byte for byte. A production save of any schema version loads and
  enters campaign rules once, on its first load (ARCHITECTURE.md, "Legacy migration limits").
- A save written by the pre-release preview build is refused whole (X.3,
  `keep-refusing-preview-saves`, vote-1795021413579-mi9igot): a pasted code is refused by name
  and the run is unchanged; a stored one is backed up with a notice naming the preview build.
  An entry under the preview build's old keys is ignored and left untouched.

## GitHub Pages

The playable web deployment is https://williamzujkowski.github.io/daemon-zero/.
GitHub Pages uses the repository's GitHub Actions publishing source. On pushes
to `main`, the `ci` workflow publishes only after its complete `verify` job passes,
including security, SBOM and production E2E at both the root and Pages subpath.
PRs run these checks but cannot deploy. Only the separate deployment job receives
`pages: write` and `id-token: write`; verification retains read-only permissions.

`make build-pages` sets `DAEMON_WEB_BASE_PATH=/daemon-zero` for Expo's
`experiments.baseUrl` and writes `dist/daemon-zero/`. That directory alone becomes
the Pages artifact. `make e2e-pages` serves it under the real subpath and runs all
production scenarios at phone and desktop sizes, including asset-path checks.
`make e2e-live-pages` plays the same export live from a fresh profile to an ending under
the subpath, on phone and desktop: save transfer, reload, a wipe, a cold start after an
absence and the ending's reload all come back at `/daemon-zero/`, and no request leaves
it. It takes minutes per viewport, so it runs beside the root journey in the nightly
`live-journey` workflow and reports rather than gates; it is not part of the `verify` job
that deploys.
Ordinary `make build-web`, development and native builds keep the root base path;
release web archives still package the ordinary root export. Always run a fresh
`make build-web` before archiving `dist`, since Pages builds add a nested directory.

After a deploy, `make e2e-remote` checks what is actually published: it prints the commit the
newest successful `github-pages` deployment serves beside `origin/main`, then loads the live
site in a fresh browser context (terminal, MENU, reload, clean console and network). It is
read-only and not part of CI; see the "Published build smoke check" in TESTING.md.

Keep the hosting origin stable: browser saves are local to that origin, with no
cloud sync. Use Save export/import to transfer from localhost or Android.
GitHub receives normal hosting requests, not gameplay saves (see PRIVACY.md).
Roll back through a reviewed revert on `main` and the same quality gates. Once a `SCHEMA_VERSION` is in a listed
APK, a revert must not lower it: roll forward instead ("Native version codes (#753)" below).

### Saves from a newer build (#736)

A build that meets a save with a newer `SCHEMA_VERSION` shows "SAVE FROM A NEWER VERSION". It does not load that
save and does not write over it. On the web, `[ UPDATE ]` fetches the latest build. The one escape, a confirmed
"Start a new run", erases that save. This happens after a Pages rollback, or in a stale offline copy. It also
raises the cost of a careless rollback, so follow these rules:

- **A `SCHEMA_VERSION` that reached Pages and was then reverted is burned.** A re-land takes the next number, with
  a migration.
- **Never roll back past the release that holds this screen.** A build without it calls a newer save damaged,
  backs it up, then autosaves a new run over it.
- **Never roll back past the release that stops a running copy from writing over a save it did not write (#745,
  #783).** A build without it lets a tab that is still open write its older run over a newer save, including at the
  reload that would have shown this screen. Maintainer decision on #783 (comment 7799076946). If a rollback drops it
  anyway before #688's bump, the wait restarts (below).
- **Ship it before any version bump.** The release with this screen carries no `SCHEMA_VERSION` bump. #688's
  deferred bump waits at least **7 days** after the #745 release (#783, `c704e22`) first reached Pages. Pages first
  served it at 2026-12-17T08:20:52Z (deployment 8626054792), so the wait lapses no earlier than
  2026-12-24T08:20:52Z. That replaces the earlier wait of 7 days after #746, which Pages first served at
  2026-12-16T04:46Z (lapsing 2026-12-23T04:46Z). The wait lets cached pre-fix shells age out. It **narrows but
  does not close** the case of an older tab that is still running: a tab started on a build before #745
  is unprotected however long the wait (maintainer decision on #783, comment 7799076946).
- **The first bump after this screen is v46 (#878), and it carries no #688 change.** The rules here speak of "#688's bump" as
  that first one. #878 took its place: it waited out the 7 days and ran both checks below, and its PR lists the results. #688's
  own change may land at 46 or later. Its fence (`tests/fixtures/exchange-id-fence.json`) asks for a version past 45, which 46
  satisfies, and soundly: the fence exists so a build without fix (a) refuses such a save, and every build that reads 46 has
  fix (a). **Once 46 is on Pages, never roll back below it: fix forward.** A reverted 46 is burned.
- **Before #688's bump lands, check every deploy in the wait, not only the current one (#786).**
  `make pages-deployment` shows only the commit Pages serves now, so it cannot see a rollback that was later undone.
  List every `github-pages` deployment created since #783 merged (2026-12-17T08:08:08Z). That covers every deployment
  that could serve after 2026-12-17T08:20:52Z: the one before #783's (8623577165, `3360ee6`) went inactive when
  #783's replaced it. For each deployed commit, check two things. The compare status says whether `c704e22` is an
  ancestor. That alone misses a rollback by revert on `main` (the method above), whose commits stay descendants, so
  the check also reads two files at that commit and requires the code a revert would remove: #783's refusal to write
  over a save this copy did not write (`throw new SaveYieldedError` in `src/app/saveSlot.ts`) and #746's hold of a
  newer save (`instanceof SaveVersionError` in `src/app/storage.ts`). A clean revert of either release removes its
  marker. `tests/release-wait-record.spec.ts` fails if today's files lose a marker, so the check is updated with them.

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

  Every line must end in `ahead yes` or `identical yes`. Anything else stops the bump: `behind` or `diverged`, a
  `no (...)` guard, an error, or no line for a deployment you expected.
  A rollback that dropped #783's fix restarts the wait: a deployment that reached `success` drops the fix if its line
  ends in `behind`, `diverged` or `no (src/app/saveSlot.ts)`, and the 7 days count again from the earliest first
  `success` among deployments created after the last such drop whose lines pass (maintainer decision on #786, comment
  7881502339).
  The check prints only the last missing marker, so a line ending in `no (src/app/storage.ts)` is also a drop of #783's
  fix when `fixkept` prints `fix dropped` for its commit.
  The wait lets cached pre-fix shells age out, and Pages could serve one until a passing deployment was served in place
  of the rollback; a passing deployment Pages never served (failed or cancelled) does not end the rollback, and the days
  already waited do not count. A line must pass in full, so a deployment with #783's fix but without #746's marker does
  not restart the wait; the maintainer rules on it. Paste this to define the two lookups, then run
  `served <deployment id>` and `fixkept <commit sha>`:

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

  Record a restart before #688's bump, in one reviewed docs PR that changes this section and the save-schema-change
  skill together. In both, the record takes the restart deployment's first `success` time and id, in the same sentence
  form, so the wait lapses 7 days later. The rollback check selects deployments created at or after that deployment's
  `created_at`. The replaced record's two times and the old check start stay once each as history, and the PR adds
  them to the history list in `tests/release-wait-record.spec.ts`. Every other failure (`no (src/app/storage.ts)` with
  the fix kept, a failing deployment that never reached `success`, an error, or a missing line) still goes to the
  maintainer, who decides whether the wait starts again.

  Design record (#786): the restart rule is option R1 of design spec revision 2 (comment 7881874365, baseline
  `c37300e`), approved as written by design reviewer DR1220-A (comment 7881904952) and design reviewer B (comment
  7881907774), on the maintainer decision in comment 7881502339. Revision 1 (comment 7881668583) drew a
  `REQUEST_CHANGES` from each (comments 7881772738 and 7881790571); revision 2 resolved both, and no dissent remains.
  The rule is deliberately stricter than the decision text, which counts from "a deployment containing the fix": only a
  deployment whose whole line passes restarts the wait. Two nonblocking notes would change the pinned wording, so they
  wait for a later revision: DR1220-A's "the last drop of the fix (either rule)" in place of "the last such drop" (the
  text already calls a classified `no (src/app/storage.ts)` line "also a drop"), and reviewer B's optional "and no
  earlier than the last drop's `inactive` time". Both reviewers noted that ordering drops by `created_at` assumes
  success order follows creation order, which holds while `deploy-pages` runs only on pushes to `main` with
  `cancel-in-progress`; a reviewer of a restart PR compares the success times, not only the creation order.
- **Then list every commit on `main` since `c704e22` that touched a save file (#842, #844).** The markers catch a revert,
  not every edit that weakens the guards, so the edits themselves are listed:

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

  It walks each file's history on `main` and drops only the commits `c704e22` already holds (`behind` or
  `identical`), so a failed call prints its error instead of hiding a commit. It selects by ancestry, not with the
  `since` parameter: `since` filters by committer date, which a branch's commits keep when a merge commit brings them
  in later, and this repository allows merge commits. It covers only `src/app/saveSlot.ts`, `src/app/storage.ts` and
  `src/app/platform.ts`. An edit to any other file falls outside this check: for example `src/app/runtime.ts` or
  `src/app/session.ts` (what happens after `SaveYieldedError`), or a new module that writes the save key directly.
  `platform.ts` is listed because its native adapter (`createNativeStorage`) is what the #786 assumptions in
  ARCHITECTURE.md rest on. Whoever lands #688 lists each line in the #688 PR. A commit not already reviewed as
  preserving the guards goes to the maintainer, who decides whether the bump waits.
- **These rules apply to Android releases too.** Android has no `[ UPDATE ]`, and an APK install replaces the
  running app, so the version-code rules in "Native version codes (#753)" below are what stop an older APK
  replacing a newer build.

Saves that earlier builds already moved to `daemon-zero.save.corrupt-backup` cannot be recovered in the app. That is
the recorded cost of the decision on #736.

The steps for a schema change under these rules: `.claude/skills/save-schema-change/SKILL.md`.

### Native version codes (#753)

Android refuses to install a lower `versionCode` over a higher one, but replaces an equal one silently. While the
code was fixed at 2, the published `v0.2.0-rc.1` APK (schema 4, without the newer-save screen) could install over
a current build signed with the same key, call its save damaged and autosave a new run over it. Spec revision 2 on
#753 (comment 7802133973), design-approved in 7802171185 and 7802171427; maintainer decision in 7804812645.

- **Android `versionCode` and iOS `buildNumber` are one release counter.** `buildNumber` is always
  `String(versionCode)`.
- **`release-versions.json` lists every code that left the build machine** on an APK signed with a persistent key
  (the test key, or a future production key). A release is listed with its tag and `version` (the APK's
  `versionName`: `expo.android.version ?? expo.version` at the tagged commit). A tester APK handed out without a
  release, for example for physical qualification (#6), is listed as `burned` with its date and reason. Each entry
  records its commit and the `SCHEMA_VERSION` it carries.
- **A listed code is burned:** never reuse it or go below it, and never edit or remove an entry. `app.json` always
  holds the next unlisted code; `tests/release-versions.spec.ts` (rules in `scripts/release-versions.ts`) fails
  otherwise.
- **The ledger is append-only, and CI checks it (#820).** Every entry `release-versions.json` has held on `main` since
  #800 (`7f40fdc6`) must stay in it, identical and in the same order. New entries go only at the end. The check compares
  against every recorded version along the PR's base branch (on a push, along `main`), so a rollback stays red on every
  later run until it is repaired (see "Repairing a red ledger step" below). `burned` entries are no exception. Identity is the parsed JSON
  value: whitespace and key order inside an entry carry no meaning; any changed, added or removed key does.
  After the seeds, a valid change to the ledger files is one of two kinds: an entry appended at the end of
  `release-versions.json` (with `app.json` raised to the next code), or a correction record appended to
  `release-versions-corrections.json` (below). R1-R11 check the file as it stands and miss each of these edits, which
  the check fails as A2 (an entry recorded on `main` is missing or changed; #818, #819 review 7848956699):
  - removing the newest entry and lowering `app.json` to its code;
  - lowering the newest entry's code (and build number) and lowering `app.json` with it;
  - removing the newest entry and lowering `app.json` and `SCHEMA_VERSION` together (R11 then compares with the
    entry before it, so this would roll back the schema of a listed APK, which "Roll forward" below forbids);
  - lowering the newest entry's `schemaVersion` together with `SCHEMA_VERSION`;
  - removing a middle entry.

  Rules A1-A7 are in `scripts/release-ledger-append.ts` and `scripts/release-ledger-repo.ts`; spec revision 2 on #820
  (7847210921) as amended by revisions 3 (7847384704) and 4 (7847483184), design-approved in 7847525610 and
  7847553524; maintainer decisions in 7847999134.
- **Repairing a red ledger step.** What repairs it depends on what the edit that reached `main` did (#821 release
  review 7850293910 N1):
  - **An entry or correction record was removed:** a forward PR puts it back where it was. No decision is needed.
  - **An entry was changed** (a field value, a lowered code or `schemaVersion`, a flipped `kind`): the changed form is
    now a recorded version too, so the check requires both the original and the changed entry. Putting the original
    back stays red (A2). The repair is a `replace` record from the changed value back to the original, which needs a
    maintainer decision under "Who decides". Where that record would lower `versionCode` or `schemaVersion` or change
    `kind`, no record can do it, and the repair is an anchor move (below), also maintainer-decided.
  - **Entries or correction records were reordered:** both orders are now recorded, so restoring the original order
    stays red (A3 for entries, A4 for records), and so does keeping the new one. No forward PR can satisfy both; the
    repair is an anchor move (below), which needs a maintainer decision (#821 release review 7850748991 B1).
- **Merge any PR touching `release-versions.json` or `release-versions-corrections.json` by squash only.** A rebase
  merge records each PR commit on `main`, and a wrong intermediate entry would then have to stay forever.
  Rebase merging was turned off in the repository settings on **2026-12-20**: the maintainer turned off "Allow rebase
  merging" himself (decision 7847999134, Q5 (i)), and REST then read `allow_rebase_merge` false, with squash and
  merge-commit merging still allowed (#820 comment 7881553258, #822 comment 7881553442). The setting does not make a
  PR squash-only, so this written rule still applies.
- **Corrections.** A mistaken entry is corrected only by an appended `replace` record in
  `release-versions-corrections.json`, naming the entry exactly before and after, the issue and the maintainer's
  decision comment:
  `{"op":"replace","from":{…},"to":{…},"issue":<n>,"decision":"<comment id>","date":"YYYY-MM-DD","reason":"…"}`.
  A correction can never remove or reorder entries, lower `versionCode` or `schemaVersion`, or change `kind`. A PR
  adding one changes nothing but the two ledger files and `app.json`. A record that breaks these rules and reached
  `main` without review is kept but void: it is never applied. Records are never removed or edited; a wrong record is
  fixed by appending another. A record that reached `main` without review is checked for its form only (void or not);
  the new-record rules (decision reuse, A7 scope and the effect rule) apply when a record is added, not on later runs,
  so they are not sticky across a bypass. Such a record still cannot remove, reorder, lower or re-`kind` an entry.
- **Who decides.** On this repository the maintainer and the agents post as the same account, so the login proves
  nothing. Agents post only through the Claude app, so their comments show `performed_via_github_app: claude`. A
  comment the maintainer types himself shows `null`. The cited decision comment must also be **unedited** (`updated_at`
  equals `created_at`), because an edit keeps the `null`. A typo is fixed by posting a new comment. **The decision
  comment (for a correction or an anchor move) is posted by the maintainer directly, outside Claude, names the exact
  correction (op, the entry's code, and the field with its before and after values) and is never edited; both
  reviewers fetch it through REST and quote `performed_via_github_app` (`null`), `created_at` and `updated_at`. An agent
  merges such a PR only after a relayed maintainer instruction naming the PR number and head SHA** (decision
  7847999134, Q4 (d) and (b)). This holds only while no agent has a personal token. Merges show no such field, so who
  merged cannot be checked.
- **The ledger's format only grows.** Entries and correction records may gain optional fields only. Any other format
  change is a gate change and needs an anchor move. Adding an optional field to an entry already recorded changes that
  entry, so it fails A2 unless each such entry gets its own `replace` record.
- **Where it runs.** The check runs in the `checks` job (step "Release ledger is append-only (#820)") and fails closed
  when it cannot read history. `make release-ledger` (part of `make verify`) says "not checked locally" when it has no
  `origin/main`, no history or a partial clone. Locally, A7 lists untracked files too, but not an untracked symlink
  named `node_modules` (a copy linked to a shared install), which `.gitignore`'s `node_modules/` does not match
  (#821 release review 7850293910 N5); `ci` lists no untracked files.
- **Anchor move** (`LEDGER_ANCHOR` in `scripts/release-ledger-repo.ts`), only for a history no forward PR can satisfy:
  two entries or two correction records reordered, a `kind` flipped on a code, a value raised or lowered that a
  correction cannot map back, or a rebase-merged intermediate.
  A removed entry or record that can be put back, or a changed entry that a valid `replace` record can map back, is
  never a reason: repair it that way. All of these must hold:
  1. No forward PR could satisfy the rule.
  2. No code is un-burned: every `versionCode` of every recorded version from the old anchor to the new one, with the
     valid (non-void) corrections applied, stays listed in the new anchor's ledger. Command (a) lists raw codes, so a
     code a valid correction raised shows up there and is named as exempt in the decision. A `kind` may differ only
     where the named wedging commit forces it, and a lower `schemaVersion` only for an intermediate value no APK
     carried, said explicitly in the decision.
  3. A maintainer decision, under "Who decides", names the wedging commit, the new anchor and every exception under 2.
  4. The new anchor is a first-parent commit of `main` after the wedging commit.
  5. One labelled gate-change commit changes `LEDGER_ANCHOR` and its pin in `tests/verify-release-ledger.spec.ts`,
     with two reviews.

  The PR record contains (a) the list of codes, run in a checkout of `main` with full history; it prints the codes
  missing from the new anchor and must print `[]` (an unparseable version is named on stderr):
  ```sh
  OLD=<old>; NEW=<new>
  ALL=$(for c in $(git rev-list --first-parent "$OLD^..$NEW" -- release-versions.json); do
    git show "$c:release-versions.json" | jq -c '[.[].versionCode]' || echo "$c unparseable" >&2
  done | jq -s -c 'add | unique')
  echo "every code recorded since $OLD: $ALL"
  git show "$NEW:release-versions.json" | jq -c --argjson all "$ALL" '$all - [.[].versionCode]'   # must be []
  ```
  and (b) the old-anchor run, from a clean worktree checked out at `<new>` that has its own install (it runs `tsx` only;
  no package manager); say which install was used:
  ```sh
  RELEASE_LEDGER_BASE=<new> node_modules/.bin/tsx -e "
  import('./scripts/release-ledger-repo.ts').then(({ checkLedgerRepo }) => {
    const r = checkLedgerRepo({ mode: 'local', root: process.cwd(), env: process.env, anchor: '<old>' });
    console.log(r.lines.join('\n'));   // the last line is the verdict
  });"
  ```
  Its quoted output must show the version list down to `<old>` and `verdict: pass` or `verdict: fail` with failures
  only from the named wedging commit. `verdict: skip` (partial clone, missing anchor object, root mismatch) is not
  evidence. An anchor move cannot roll the ledger back in the same PR, because P's own version still binds.
- **After a release or tester APK, a record PR** appends its entry and bumps `app.json` to the next code. Build no
  other persistent-key APK until it merges. Two local builds between releases share the pending code; that is
  fine only while neither leaves the build machine.
- **Never roll back an Android release.** The never-roll-back rules above (#746, #783) apply: tag or hand out only a
  `main` commit at or after the last listed commit, never one before #746 or #783. A higher code on older code is
  still a rollback.
- **Roll forward without lowering `SCHEMA_VERSION`.** Once a `SCHEMA_VERSION` is in a listed APK, back out the
  behaviour with a forward change (and a migration if needed) that keeps `SCHEMA_VERSION` at least that number.
  A plain revert of the bump would put a lower schema under a higher code, and on Android nothing would offer an
  update. `tests/release-versions.spec.ts` fails when `SCHEMA_VERSION` is below the last listed `schemaVersion`.
- **Check the APK.** `make android-release` compares the APK's `aapt2 dump badging` `package:` line with
  `app.json` (`scripts/android-apk-version.sh`) and fails on a mismatch or a missing `aapt2`; the CI lane checks
  its own APK the same way. Record that `package:` line in the release notes.
- **Switching signing keys** (CI's disposable key, the test key, a future production key) forces an uninstall,
  and with `allowBackup: false` that erases the save. Version codes play no part in it.

### Installing and playing offline

Open the game over HTTPS and use the browser's Install or Add to Home Screen
action when offered. On iPhone, use Safari's Share menu and choose Add to Home
Screen. An installed window can get separate save storage. Export your run from
the browser's Save menu and import it in the installed copy if it opens a new run.

A successful online start prepares the HTML and executable assets for subsequent
offline launches. The first tab can still depend on its connection while that
preparation runs. A prepared release opens on the next navigation, even in an
ordinary browser tab. Audio stays on demand and unplayed clips may be unavailable
offline. Browser eviction can remove cached files, and a Save export is portable
across browser storage changes.

Updates verify a matching set of files and can reuse unchanged Metro chunks. The
new release waits until all controlled game tabs and installed windows close. It
never reloads a running game. The first visit still downloads the initial game
bundle. A change to that bundle downloads the changed bundle as a whole.

For online recovery, close other game tabs and windows and visit the game URL
with `?fresh=1` to load the published document from the network. The recovery
visit uses the same Save menu and origin. Keep a coherent worker at
`service-worker.js` during a rollback. If retiring offline support entirely,
publish a retirement worker at that same URL so the browser can transition away
from the existing cached version. Its activation should delete only this game's
scoped caches and unregister the worker while preserving save storage.

## Local Android release

Install the SDK/JDK with `scripts/bootstrap-ubuntu.sh --android`, source
`~/.config/daemon-zero/android-env.sh`, and supply these environment variables
from the local credential store (never a tracked file or command-line password):

- `DAEMON_ANDROID_KEYSTORE`: absolute path to a keystore outside the repository.
- `DAEMON_ANDROID_STORE_PASSWORD` and `DAEMON_ANDROID_KEY_PASSWORD`.
- `DAEMON_ANDROID_KEY_ALIAS`.

`make android-release` also needs `jq` on `PATH` (the bootstrap's OS packages include it): the APK version check
(`scripts/android-apk-version.sh`) reads `app.json` with it and fails with `jq is required to read app.json` without
it. The specs that run that check, `tests/android-apk-version.spec.ts` and `tests/android-build-retry.spec.ts`, and
`tests/android-bundle-manifest.spec.ts`, whose helper (`scripts/android-bundle-manifest.sh`) reads `package.json` with
`jq`, need it wherever the unit suite runs (hosted Ubuntu runners have it).

Then run `mise exec -- make android-release`. Expo generates disposable ignored
`android/` sources; the script preserves the package scripts that prebuild would
otherwise rewrite. Gradle builds both `android/app/build/outputs/bundle/release/app-release.aab`
and `android/app/build/outputs/apk/release/app-release.apk`. It fails if signing
variables are missing. The Gradle signing initializer overrides Expo's default
debug signing for the release variant without writing passwords to a file.

Install the APK with `adb install -r <apk>`. Verify a cold launch with no Metro
connection, manual input, a purchase, background/foreground and force-stop/
relaunch. Inspect the packaged manifest for no INTERNET permission, disabled
backup and no debuggable flag, and compare its permissions with the table below. Check APK signatures with SDK `apksigner verify`.
Inspect the APK/AAB embedded JS/Hermes bundle for forbidden development markers, and check it for `package.json`
strings (#806): extract it with `unzip -p <apk-or-aab> assets/index.android.bundle > /tmp/index.android.bundle` (in
an AAB the path is `base/assets/index.android.bundle`), then run
`bash -c 'source scripts/android-bundle-manifest.sh; android_check_bundle_manifest /tmp/index.android.bundle package.json'`.
It greps the bytes, unbounded, for the `packageManager` value (`pnpm@<version>`, read from `package.json`) and each
`tsx scripts/<file>.ts` command the scripts run, and fails listing any it finds. The markers are unbounded on purpose:
Hermes packs overlapping strings into one table, so in a planted leak compiled with `hermesc` the bounded markers of
`tests/manifest-strings.ts` matched only 2 of 62, while the packageManager value and every command still matched.
The CI lane runs the same check on its APK and prints the result to the job log and the step summary. Known limit:
Hermes stores a string that holds any non-ASCII character as UTF-16, and the markers are matched as ASCII bytes only,
so a manifest inlined as one escaped string (the #801 `JSON.parse("…")` shape) after `package.json` gained a non-ASCII
character would pass. That is not reachable today: `package.json` is ASCII, and Metro emits it as an object literal,
whose `packageManager` value and commands stay separate ASCII strings.
The APK and AAB must come from the same source, version and signing configuration.

A local test key is not a production upload key. Do not submit its artifacts to a
store or promise updates signed by it. A future production key must be retained
securely by the maintainer; losing it can prevent updates. Native version codes
and iOS build numbers are explicit in app.json and follow "Native version codes (#753)": the code in
app.json is always the next one not listed in `release-versions.json`.

## Android permissions and size

Recorded 2026-11-16 for 0.2.0-rc.1 (versionCode 2), from a test-signed release APK built by
`make android-release` and installed on an emulator (`dumpsys package com.daemonzero.app`,
"requested permissions"). This replaces the permission line in REVIEW-M6.md, which predates
audio (#186 item 3). The app asks for nothing itself (`android.permissions` is `[]`); every
entry comes from a library.

| Permission | Declared by | Why it is there, and whether the app needs it |
|---|---|---|
| `android.permission.VIBRATE` | `expo-haptics` (its AndroidManifest.xml) | Needed: haptic feedback on presses |
| `android.permission.MODIFY_AUDIO_SETTINGS` | `expo-audio` (its AndroidManifest.xml and its config plugin, unconditionally) | Kept: `setAudioModeAsync`, which the app calls before any playback, sets the audio mode and speaker routing through `AudioManager` (`AudioModule.kt`, `updatePlaySoundThroughEarpiece`). Normal-level, no prompt |
| `android.permission.ACCESS_NETWORK_STATE` | `androidx.media3:media3-common` and `media3-exoplayer` 1.9.1, the player inside `expo-audio` (manifests inside the AARs) | Kept: the player library declares it for itself, and removing it was not shown safe. It lets the app see *whether* the device has a connection. It cannot open one: see `INTERNET` below. Normal-level, no prompt |
| `${applicationId}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | `androidx.core` 1.17.0 (manifest inside the AAR; the version the hosted Android lane reports as resolved, `androidx-core.log`, and expo-modules-core's request since SDK 59) | A signature-level permission the app defines for its own unexported broadcast receivers; grants nothing to anyone else |

Removed from the build by `android.blockedPermissions` in `app.json`:

- `INTERNET`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`: declared by `expo-file-system`
  (linked through `expo`); the game uses none of them. `INTERNET` being absent is what
  PRIVACY.md rests on.
- `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`: belt and braces; `expo-audio`'s plugin is also
  configured with `recordAudioAndroid: false`.
- `WAKE_LOCK`, blocked on 2026-11-16: declared by `media3-exoplayer` for its optional wake
  mode. Nothing in this app uses it: `expo-audio` never calls `setWakeMode` (no `WakeLock`,
  `PowerManager` or `setWakeMode` anywhere in its Android sources or in the other linked
  modules), the app plays nothing in the background, and it runs no headless JS task. On the
  emulator the build without it played, paused, resumed and switched the score normally.

No foreground service, notification, microphone or storage permission is present, and
background playback stays disabled in the `expo-audio` plugin options.

**Keeping this true.** `tests/release-permissions.spec.ts` runs
`scripts/android-permissions.sh`, which lists every permission declared by a library the
build links (Expo-autolinked modules and direct dependencies) without a native build, adds
the AAR permissions above, subtracts the block list, and fails unless the result is exactly
the first table. It cannot read manifests inside Maven AARs, so those are listed by hand in
the test and pinned to media3 1.9.1; when `expo-audio` moves to another media3 the pin fails.
Then, and before any release, read the real thing:

```bash
mise exec -- make android-release
"$ANDROID_HOME"/build-tools/*/aapt2 dump permissions android/app/build/outputs/apk/release/app-release.apk
# which library contributed each line:
grep -n 'uses-permission' -A2 android/app/build/outputs/logs/manifest-merger-release-report.txt
```

**Size.** The same APK is 92,206,340 bytes, against 67,193,386 at M6: 25,012,954 more.
Read from the APK's own file table (`unzip -lv`):

| In the APK | Bytes | Share |
|---|---|---|
| Native libraries, four ABIs (x86 17.7 MB, x86_64 17.1 MB, arm64-v8a 16.6 MB, armeabi-v7a 11.4 MB) | 62,748,796 | 68.6% |
| The six scores (`res/*.mp3`, stored uncompressed, byte-for-byte the manifest total) | 22,251,291 | 24.3% |
| The fourteen voice clips | 591,400 | 0.6% |
| Dex (Java/Kotlin code) | 2,782,566 | 3.0% |
| Hermes JavaScript bundle | 2,196,828 | 2.4% |
| Everything else (resources, manifest, signature) | 957,265 | 1.0% |

Since 2026-11-17 the six scores total 22,092,180 bytes, 159,111 fewer: their container tags
were replaced with neutral ones plus an AI-origin comment, and the audio is unchanged (#193,
[SOUNDTRACK.md](SOUNDTRACK.md)). The APK was not rebuilt or re-measured for that change, so
the table above is still the 2026-11-16 measurement.

Audio assets are 22,842,691 bytes, 91% of the growth since M6. The remaining 2.2 MB was not
attributed file by file, because the M6 APK was not rebuilt for comparison; it is the size of
the audio library's code (media3 arrives with `expo-audio`) plus dependency updates since.
The universal APK carries every ABI; the AAB from the same build is 70,910,022 bytes and a
store would deliver one ABI's libraries from it, roughly 17 MB instead of 63. Each further
score adds its file size once: MP3 is not compressed again inside the package.

## EAS and iOS

`eas.json` pins CLI 27.7.2, with preview APK and production AAB profiles (both carry
production content; see "One content composition"). Authenticate
and link a maintainer-owned EAS project before running
`pnpm dlx eas-cli@27.7.2 build --platform android --profile production`.
Use EAS-managed signing secrets; local `credentials.json` is ignored. Never put
credentials in app.json, eas.json or GitHub comments. No EAS account or production
credential was available for this local verification. iOS needs a Mac or an
authenticated EAS account and Apple signing; it is not claimed as built.

The identity is `com.daemonzero.app` on both platforms. Icons are reproducibly
rendered by `python3 scripts/generate-branding.py`. The dark splash uses the SDK's
splash plugin. Network updates and Android automatic cloud backup are disabled.
See [Expo signing](https://docs.expo.dev/app-signing/existing-credentials/),
[build profiles](https://docs.expo.dev/eas/json/) and
[splash configuration](https://docs.expo.dev/versions/latest/sdk/splash-screen/).

## Publishing

Merge only the exact reviewed head after CI passes (`.claude/skills/merge-pr/SKILL.md`). Tag that main commit, attach
the APK/AAB, static web archive, `SHA256SUMS.txt` and `sbom.cdx.json` to a GitHub
release. v0.2.0-rc.1 uses app/package version 0.2.0-rc.1, Android versionCode 2
and iOS buildNumber 2 (no iOS native qualification claimed).
For each release, following "Native version codes (#753)":
1. Build from that `main` commit with the pending code in `app.json`; `make android-release` checks the APK
   carries it.
2. Put the APK's `aapt2 dump badging` `package:` line in the release notes.
3. Open the record PR at once: append the release to `release-versions.json` (tag, `version`, code, build number,
   commit, `schemaVersion`) and bump `android.versionCode` and `ios.buildNumber` to the next code. A tester APK
   handed out without a release gets a `burned` entry in the same way.
A version bump changes `package.json`, `app.json` (`expo.version`) and `src/ui/appVersion.ts` together;
the native `versionCode` and `buildNumber` in `app.json` are separate: they follow "Native version codes (#753)"
above, not the version bump.
The Help page reads the constant, not `package.json`, so the web bundle does not carry the manifest's
scripts and toolchain pins (#784). `tests/release-config.spec.ts` and `tests/no-package-json-in-app.spec.ts`
fail when the three disagree or when app code imports `package.json`; the production export spec above is the
backstop for an import spelled in a way the source scan misses.
That backstop reads every file of `expo export --no-bytecode`; the Hermes `.hbc` bundle that ships in the
APK/AAB is checked for `package.json` only by its unbounded markers (`scripts/android-bundle-manifest.sh`, run by the
CI lane on its APK and by hand in the Android release steps above), and the manual inspection for development
markers stays.
Test-only signing must be called out in the title/notes and published as a
prerelease. Production signing/store distribution is a later maintainer task.
Do not publish keystores, credential JSON, passwords or review save databases.

The existing audit, secret, OSV and Trivy scans remain required. CodeQL runs as a
separate workflow (`.github/workflows/codeql.yml`, added 2026-11-16 on maintainer
instruction, after the v0.2.0-rc.1 review); check its code-scanning alerts before
tagging. A dependency-review workflow checks every pull request's dependency changes
for known vulnerabilities and disallowed licenses. [PRIVACY.md](PRIVACY.md)
is the store disclosure. Physical Android qualification (#6), iOS and store
review remain separate from an emulator-tested local release candidate.
