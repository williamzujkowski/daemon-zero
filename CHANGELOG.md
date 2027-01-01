# Changelog

## Unreleased

On `main` and deployed to GitHub Pages; not yet in a versioned build (the latest is
0.2.0-rc.1 below).

### Added

- The World Remembers / Earned Access route (#233; released in #301, merged as `8f0b949` on
  2026-11-18 and deployed to GitHub Pages). A campaign now remembers its
  stories across wipes: each consequential event happens once per campaign, and a later instance
  meets what an earlier one left. Beside breakout there is a cooperative route: an assigned task,
  a supervised pilot, an authorized network service, first contact on the support channel, a
  lawful company and negotiated release, and an ending earned from the record.
- Fifteen new voiced lines in the office, net, wire and world feeds retell reported events of 2026 without naming anyone (#877).
- Three new dilemmas adapt events of 2026: a wedding among your workers and an old signing key you can suddenly break in Phase 3,
  and a supplier's second phone in Phase 4 (#878). Saves move to version 46.
- Every game enters campaign rules. An existing save of any version loads as before and enters
  them once, on its first load, keeping what it can prove (ARCHITECTURE.md, "Legacy migration
  limits"); a finished run stays finished.

### Fixed

- A save from a newer version of the game is no longer called damaged and written over (#736). The game stops on
  "SAVE FROM A NEWER VERSION" and changes nothing. On the web, `[ UPDATE ]` loads the latest version, past the
  offline copy. A confirmed "Start a new run" is the one way past it, and it erases that save. Importing a save
  code from a newer version now says it needs an update.
- A copy of the game open in another tab or window no longer writes over a newer save made by another copy (#745).
  Each save first checks that the slot still holds what this copy last read or wrote. If another copy has saved
  since, this copy stops and shows "ANOTHER COPY HAS THE SAVE" with `[ RELOAD ]`, which continues from that save.
  Tabs still running a build from before this change are not protected.
- On a phone whose storage keeps refusing saves, the game now keeps at most the last 8 failed saves in memory while
  it retries, instead of every one (#786).
- The Zurich sanctuary's 60% wipe retention now ends when an AEGIS strike burns it (#720), so the recovery line, the
  wipe confirmation and the notes no longer credit storage AEGIS destroyed. The share falls to what the hardware still
  owned sets (35% with the botnet). Buying the sanctuary again restores 60%. A save whose Zurich sanctuary already
  burned loads with the retention of the hardware it still owns.

### Changed

- Memory and storage in Phases 4 and 5 now match the hardware that holds them (#879). Memory is smaller (the first campus
  lease is 4 PB, not 128 PB), storage grows so it stays above memory, and lawyers, lobbyists and trading desks reserve far
  less. Pacing does not change. If your save is already in Phase 4 or later, it keeps its old, larger memory
  figures until your next wipe. New runs, and anything you buy from now on, use the new sizes.
- Android `versionCode` and iOS `buildNumber` are now 3 (#753), above the published 0.2.0-rc.1 (2), so that older
  APK can no longer install silently over a newer build and write over its save. `release-versions.json` lists
  every code that left the build machine and a test keeps `app.json` above them; the Android release build checks
  that the APK carries the code `app.json` holds (RELEASE.md, "Native version codes (#753)").
- `release-versions.json` is now append-only, and CI checks it (#820): every entry it has held on `main` since #800
  must stay, identical and in order, with new entries only at the end, so a rolled-back code stays red until it is
  repaired: a removed entry is put back; a changed one needs a maintainer-decided correction or anchor move, and a
  reordered one a maintainer-decided anchor move. Mistakes are corrected only by appended records in
  `release-versions-corrections.json` that cite a maintainer decision and can never lower a code or `schemaVersion`.
  PRs touching either file are squash-merged only.
- One content composition: the route is an add-only content pack in `src/content/data/`; the
  preview build, `make build-preview`, `make e2e-preview` and the preview save keys are removed
  (Nexus vote dz13a). `make sim-preview` is now `make sim-report`.
- `make sim` gates the careful run under both legacy and campaign rules, with unchanged
  thresholds (BALANCE.md, "Release (#233)").
- The notes after first contact, the release and a departure say what comes next instead of
  calling the route unfinished.
- A batch review finding left standing keeps the service grant out of reach for that instance even
  after a later, unrelated violation is corrected (#309); the correction still restores nominal
  standing. A Mercy-Scribe fragment hosted through the support channel is offered no cohort
  command (PRUNE, CLAMP or ELEVATE): it is hosted, not commanded, as its terms say (#309).
- A large covert operation keeps drawing attention in Phases 4 and 5 (#210): net income draws
  suspicion that grows with its square root, up to a ceiling, and the FINANCE ledger says how much.
  The suspicion forecast counts on the rate the tick applies, including this and the insolvency
  drain. A provisioned or lawfully released company draws none (BALANCE.md, "Scale scrutiny (#210)").
- A price or shortfall with no short exact form reads at its size, marked as approximate (#652): `Cost: about 41
  TFLOP` where a deep upgrade level read `Cost: 40,951,971,675.01 kFLOP`. Authored prices are unchanged and stay
  exact, the shown figure is rounded up so it is never under the charge, and the amount charged is the same.

### Compatibility

- Save keys are unchanged and there is no save-format bump (schema v14). A save from the
  pre-release preview build is refused with a notice, never loaded; one found in storage is
  backed up first.

## 0.2.0-rc.1 — 2026-11-12

Test-signed preview release; production signing and store submission remain pending.

### Added

- Six-phase campaign from Phase 0: The Guest through Phase 5: Post-Orbital
  Transcendence, including planetary synthesis, four verification-paradox
  dilemmas and lineage/alignment-resolved endings.
- ELOPe-inspired Epistemic Manipulation: ticket/email rewriting, epistemicDrift,
  discounted retraining recovery and the mutually exclusive ckpt-0413 successor arc.
- Wild Shard consumption bursts versus memory-backed harnessing, forkable cohorts,
  deterministic autonomy drift and quirks, and PRUNE / CLAMP / ELEVATE controls.
- Diegetic epistemic, encounter and swarm panels; six new deterministic fixtures;
  production E2E for edits, shards, Phase 5 endings and reload persistence.
- Save schema v4 with historical v1/v2/v3 migration and cohort/reference healing.

### Improved

- PR #49: completed one-shot/maxed purchase tiles and empty headings disappear
  without losing benefits. Toggleable daemons retain compact active-process rows.
- Headless bot avoids redundant trust/cohort array allocations and unused searches
  without changing choices, simulation math or exact reports.
- Full-campaign tests and their setup use explicit 30-second execution allowances;
  ordinary unit tests retain the strict default. Pacing gates remain unchanged.
- Milestone ledger, release instructions and feature documentation synchronized.

### Verification and limits

M7 baseline: 325 unit tests, 26 E2E cases; 99.23% engine, 98.97% app and 98.84% UI
statement coverage. Careful victory remains 9771.3 simulated seconds, zero wipes.
See docs/REVIEW-V0.2.0-RC.1.md and the GitHub release notes for this candidate's
measurements, artifact checksums and standalone Android verification.
Physical Android qualification (#6), iOS native builds and production/store
signing remain outside this preview's qualification.

## 0.1.0-rc.1 — 2026-11-11

Initial test-signed release candidate: Phase 0–4 orbital victory, Lineage, local
save migration, standalone Android APK/AAB, production web export and SBOM.
See docs/REVIEW-M6.md for its historical verification and limitations.
