---
name: merge-pr
description: Use when a daemon-zero PR may be ready to merge, to check the merge gate on the live head and base, squash-merge exactly the reviewed SHA through REST, confirm main's CI and the Pages deploy, file follow-ups for nonblocking findings and clean up. Also says what to do when the gate does not hold. Only one merge at a time.
---

# Merge a pull request

Rules: AGENTS.md, "Merge gate". This runbook checks that gate; it does not relax it.
Merges are serial: one at a time, and after each the next PR in the coordinated set of agent
PRs is refreshed when it is up (AGENTS.md, "Merge gate"; docs/AGENT-WORKFLOW.md, "Keep serial").

## 1. Read the live state

```bash
R=repos/williamzujkowski/daemon-zero
gh api $R/pulls/<n> --jq '.state, .draft, .head.sha, .base.ref, .base.sha, .mergeable, .mergeable_state'
gh api $R/branches/main --jq .commit.sha
gh api $R/compare/main...<head-sha> --jq '.merge_base_commit.sha, .behind_by'
gh api "$R/commits/<head-sha>/check-runs?per_page=100" --jq '.check_runs[] | "\(.name) \(.status) \(.conclusion)"'
gh api "$R/issues/<n>/comments?per_page=100" --jq '.[] | "\(.id) \(.created_at) \(.body | split("\n")[0])"'
```

## 2. Check the gate (all must hold)

- [ ] At least **two independent reviewers** posted `APPROVE` naming **this exact head
      SHA** (or re-confirmed it after the last head move). Author self-review, abstention
      and a failed or missing review do not count.
- [ ] No `REQUEST_CHANGES` remains unresolved: each blocking finding is fixed and that
      reviewer re-confirmed, or the reviewer accepted a recorded rationale.
- [ ] Current-head required CI is green, including security checks: `verify` (the
      aggregate of checks, every `unit`, `e2e` and `pages` shard, unit coverage, dependency
      review and the Android release emulator) and CodeQL. The shard counts are the job
      matrices in `.github/workflows/ci.yml` (the unit count is `UNIT_SHARD_COUNT` in
      `tests/shard-balance.mts`); count the check runs against them, not against a number
      written here. `deploy-pages` skipped on a PR is
      expected.
- [ ] The base is current: `behind_by` is 0 (branch protection requires an up-to-date
      `verify`). If not, update it
      (`gh api -X PUT $R/pulls/<n>/update-branch -f expected_head_sha=<head>`), wait for
      current-head CI and the reviewers' re-confirmation, and start again.
- [ ] The PR body has the verification evidence and its checklist is honest.
- [ ] **Release ledger (#820).** If the PR touches `release-versions.json` or
      `release-versions-corrections.json`, it will be **squash-merged** (never rebase: a
      rebase merge records each PR commit on `main`, and a wrong intermediate entry would
      have to stay forever), and both review records quote the ledger step's lines. If it
      adds a correction record (or moves `LEDGER_ANCHOR`), both reviewers quoted the decision
      comment as `review-pr` step 4.8 says (`performed_via_github_app` `null`, `updated_at`
      equal to `created_at`), **and** a relayed maintainer instruction names this PR number
      and head SHA. "Allow rebase merging" turned off in the repository settings on:
      **2026-12-20** (#820, decision 7847999134 Q5; confirmed through REST in #820 comment
      7881553258 and #822 comment 7881553442). Merge commits are still allowed, so the
      method is still checked here.

If any box is empty, do not merge. Go to step 5.

## 3. Merge exactly the reviewed head

```bash
gh api -X PUT $R/pulls/<n>/merge -f merge_method=squash -f sha=<reviewed-head-sha> \
  -f commit_title='<PR title> (#<n>)' --jq '.merged, .sha'
```

`sha` makes GitHub refuse the merge if the head moved after your check. Do not retry with
a new SHA without re-running step 2. `merge_method` is always `squash`, and must be for a PR
touching either ledger file.

A diff to `scripts/release-ledger-append.ts`, `scripts/release-ledger-repo.ts`,
`scripts/verify-release-ledger.ts`, their specs, the `ci.yml` step, the entry or corrections
schema, or `LEDGER_ANCHOR` is a **gate change**. It gets "never weaken a gate" scrutiny and a
separate labelled commit. A change to `LEDGER_ANCHOR` follows RELEASE.md's anchor-move
procedure: both reviewers check its conditions and quote the old-anchor run and the list of
codes (#820).

## 4. After the merge

1. Watch `main`'s runs for the merge commit:
   `gh api "$R/actions/runs?branch=main&head_sha=<merge-sha>" --jq '.workflow_runs[] | "\(.name) \(.status) \(.conclusion) \(.id)"'`
   Both `ci` and `codeql` should succeed. A red `main` comes before any next merge
   (`ci-triage`). A red "Release ledger is append-only (#820)" step on `main` is repaired
   first, before any other merge; it keeps every later run red (and Pages undeployed) until
   then. A removed entry or record: a forward PR puts it back where it was, with no
   decision. A changed entry: putting the original back stays red (both forms are
   recorded), so the repair is a `replace` record or, where that would lower a value or
   change `kind`, an anchor move. A reordered entry or record: both orders are recorded, so
   the repair is an anchor move. Every repair but the first is maintainer-decided
   (RELEASE.md, "Repairing a red ledger step").
2. Confirm Pages deployed the merge commit: `make pages-deployment` (prints the commit the
   newest `github-pages` deployment serves beside `origin/main`; fetch first), or
   `make e2e-remote` for a read-only smoke of the live site (TESTING.md, "Published
   build smoke check").
3. File one follow-up issue for the nonblocking findings left open, each with its
   reviewer comment id and file:line, and link it from the PR. Close or update the task
   issue if `Fixes #` did not. After a release or a tester APK, open the record PR that
   lists its code and bumps `app.json` (RELEASE.md, "Native version codes (#753)").
4. Refresh the other PRs in the coordinated set (the agent PRs this orchestration is
   merging; not Dependabot PRs or PRs owned by others) from the new `main`, one by one,
   when each is next up:
   `gh api -X PUT $R/pulls/<m>/update-branch -f expected_head_sha=<m-head>`. That
   moves their heads: tell each implementer, who fetches before the next commit and
   pushes normally (never a force-push to reconcile). Their CI reruns and their reviewers
   re-confirm before they merge. Retarget stacked PRs to `main` first.
5. Remove your local worktree and `/tmp` files for this PR.

## 5. When the gate does not hold

- Missing or stale approval: ask the reviewers to re-confirm the current head. Do not
  substitute a reviewer to get a different answer.
- Unresolved `REQUEST_CHANGES`: back to the implementer.
- Red CI: `ci-triage`. A known flake only gets an empty `ci: re-run` commit, under the
  conditions in AGENTS.md ("Git and GitHub workflow"), and that new head needs
  re-confirmation.
- Needs a human (permissions, branch protection, a maintainer decision, a cache purge):
  record the exact blocker, dependencies and order, and current review and check evidence
  on the PR and the umbrella issue, and stop.

Never route around the gate: no admin merge, no force-push, no change to branch
protection, CI permissions or security tooling, no merging an unreviewed SHA. If a safety
check or permission blocks an action, report it; do not try another way.
