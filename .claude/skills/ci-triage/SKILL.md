---
name: ci-triage
description: Use when a daemon-zero CI check is red or slow on a PR or on main, to read the failed job through REST, tell a real failure from a known flake by its log signature, decide whether an empty "ci re-run" commit is acceptable, and handle test-limit questions under the #686 rule. Never to mask a failure.
---

# Triage a CI failure

What CI runs and why: TESTING.md, "What CI runs", "Test runtime budget (#505)" and
"Hosted Android release emulator". Assume a red check is real until its log proves a
known flake.

## 1. Find the failed job and read its log

```bash
R=repos/williamzujkowski/daemon-zero
gh api "$R/commits/<sha>/check-runs?per_page=100" --jq '.check_runs[] | select(.conclusion != "success" and .conclusion != "skipped") | "\(.name) \(.conclusion) \(.details_url)"'
gh api "$R/actions/runs?head_sha=<sha>" --jq '.workflow_runs[] | "\(.id) \(.name) \(.conclusion)"'
gh api "$R/actions/runs/<run>/jobs?per_page=100" --jq '.jobs[] | select(.conclusion=="failure") | "\(.id) \(.name)"'
gh api $R/actions/jobs/<job>/logs > /tmp/<you>-job-<job>.log
grep -n -E 'FAIL|Error|✗|failed|Timed out|BUILD FAILED' /tmp/<you>-job-<job>.log | head -50
```

- `verify` failing alone only reports another leg: open the leg it names.
- `unit coverage` runs after a failed shard and names the failing test; it also names a
  shard whose blob report is missing (#740, #744).
- Each unit shard uploads `vitest-blob-*` even on failure (artifacts kept a day):
  `gh api $R/actions/runs/<run>/artifacts`.
- Job re-runs through the API may be refused with 403 for agents; do not look for another
  way to re-run other than the empty commit in section 3.

## 2. Match a known signature

Only these are known flakes. Confirm the signature in the log, not by the job name. Only a
row marked **Yes** in "Re-run candidate" may get an empty `ci: re-run` commit (section 3);
a **No** row is handled as its last column says. The ids are stable:
`tests/agent-skills.spec.ts` keeps `apt-source` and `shard-timeout` marked **No**, as applied
in #776 under the maintainer's decision on #774, however the rows are reworded. Record
every occurrence (run id, job id, head SHA, the matching lines) on its tracking issue, so a
real regression cannot hide behind repeated re-runs. A flake with no open tracking issue
gets one before it is re-run.

| Id | Signature in the log | Cause | Re-run candidate | Handling |
|---|---|---|---|---|
| `apt-source` | `apt-get update` 403 / failure from `packages.microsoft.com` before Playwright installs | runner's third-party apt source (#744) | **No** | Should no longer happen: `scripts/apt-drop-third-party-ci.sh` drops it in every job that installs. If it does, the guard missed a source: that is a bug, file it with the log. |
| `apt-stall` | `playwright install --with-deps` apt download stalls, retried by `scripts/retry-with-timeout.sh` | slow apt mirror (#669) | **Yes**, after the scripted retry | Already retried once. A failure after the retry is an empty re-run candidate. |
| `audio-ramp` | `signal-*.audio.ts` / `signal-transitions.audio.ts` ramp or fade length below its floor (`renderMs` below `FADE_OUT_MS - 4*RAMP_STEP_MS`, duck too short) | audio render starvation on a loaded runner, the #244 class (TESTING.md, "Clocks") | **Yes**, if it is the only failure and the PR touched no audio code | Empty re-run candidate if it is the only failure and the PR touched no audio code. #244 is closed and no open issue tracks recurrences yet (one was seen on #751, job 49757611262): open one, or ask the orchestrator to, before the first re-run, and record each occurrence there. |
| `android-plugin-portal` | Android: `Could not resolve plugin artifact 'org.gradle.toolchains.foojay-resolver-convention...'`, or `Could not resolve org.gradle.toolchains:foojay-resolver` with an innermost `Received status code 429`/5xx | Maven Central / plugin-portal rate limit behind Gradle's "not found" text (#749) | **Yes**, after the lane's retry | The lane already probes (`plugin_portal_probe_0=...`) and retries once (`native_build_retry=plugin-portal`). Read the probe lines. A failure after the retry is an empty re-run candidate. |
| `android-system-anr` | Android journey: a "System UI isn't responding" / "Process system isn't responding" dialog naming a process other than `com.daemonzero.app`, journey timed out at BOOT SEQUENCE, no `am_crash`/`am_anr` for the app | emulator system ANR (#737) | **Yes**, after the journey's three Waits; never for an ANR or crash of the app | The journey answers Wait up to three times (`system_anrs` in `journey.json`). If it still failed, empty re-run candidate. An ANR or crash **of the app** is a real failure. |
| `shard-timeout` | Unit shard cancelled at the 15-minute job limit | a shard on a slow runner (#669, #715) | **No** | Not a flake to re-run away: check which spec ran long against `tests/shard-measurements.json` and the runtime budget section. |

Anything else is a real failure until shown otherwise: reproduce locally with the failing
spec (`node_modules/.bin/vitest run --coverage.enabled=false <spec>` or
`bash scripts/e2e-lock.sh pnpm exec playwright test --config tests/e2e/config.ts <spec>`),
fix it with a regression test, or record why it is unrelated with evidence from `main`.

A red **"Release ledger is append-only (#820)"** step in `checks` is always a real failure,
never a `ci: re-run` candidate: it reads only git, and its lines name P, the anchor, each
recorded version and the rule (A1-A7, RELEASE.md "Native version codes"). It is sticky: a
rollback that reached `main` keeps every later push and PR red until it is repaired: a
removed entry or record is put back by a forward PR; a changed entry needs a `replace`
record or an anchor move, because putting the original back stays red; a reordered entry
or record needs an anchor move, because both orders are recorded. The last two are
maintainer-decided (RELEASE.md, "Repairing a red ledger step"). Reproduce it with
`make release-ledger` after a fetch.

## 3. When an empty re-run commit is acceptable

This is a rule in AGENTS.md ("Git and GitHub workflow"), approved by the maintainer on
#763 and narrowed to rows marked as re-run candidates on #774 (comment 7793522541); this
section applies it. It exists because agents cannot re-run jobs. It is for a
known flake only, and each use is recorded on that flake's tracking issue. Use it only
when all of these hold:

- the log matches a known signature above whose "Re-run candidate" is **Yes**, under that
  row's condition (quote the matching lines);
- every other job on the head passed;
- the PR's diff does not touch the failing area (an audio change does not get an audio
  re-run);
- the same signature did not already fail the previous `ci: re-run` head (a repeat is a
  pattern to investigate, not a flake to retry).

Then push an empty commit to the PR branch and record why in a PR comment and on the
flake's tracking issue (run id, job id, head SHA, quoted signature):

```bash
git commit --allow-empty -m 'ci: re-run' && git push
```

The new head needs current-head CI and the reviewers' re-confirmation like any other head.
Never use a re-run to get past a failure you have not identified, a second failure of the
same kind, or a failure on `main` you have not reported.

## 4. Slow tests and limits

- A spec near its limit is made cheaper first (TESTING.md, "Test runtime budget"):
  memoised shared runs, worker runs outside coverage, shorter provable budgets, the shard
  list.
- A test is near its limit when hosted max >= 0.65 x limit or median x 2.4 > limit (#686).
- A limit is raised only when nothing is left to make cheaper, in a **separate commit
  labelled limits-only**, citing the hosted median and maximum and the 2.4-times check.
  Never inside a feature or fix commit.
- When a PR changes what a spec costs, refresh `tests/shard-measurements.json` as
  "Test runtime budget" describes.

## 5. On main

A red `main` is inherited by every PR refreshed from it, so triage it before the next
merge, post the finding on the related issue
(or a new one), and tell the polling owner. Pages deploys only from a green `main` run;
check `make pages-deployment` after it recovers.
