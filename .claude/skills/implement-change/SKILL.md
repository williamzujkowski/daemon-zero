---
name: implement-change
description: Use when you are the implementer of a code, test, CI or docs change in daemon-zero, from the task issue to an open PR with evidence. Covers the scope/risks comment, a worktree with its own install, a regression test shown failing without the fix, make verify and its known local failures, and opening the PR with the template. Not for reviewing or merging.
---

# Implement a change

Rules: AGENTS.md ("Definition of done", "Git and GitHub workflow", "Code standards").
Parallel work and workspaces: docs/AGENT-WORKFLOW.md. Pick a narrower skill as well when
the change is a save schema, content numbers, dependencies, a design rule or Android.

## 1. Issue first

1. Find or create the task issue (one issue per task). Create through REST if GraphQL is
   unavailable:
   `gh api repos/williamzujkowski/daemon-zero/issues -f title='...' -F body=@body.md -f 'labels[]=task'`
   Reference the milestone or umbrella issue.
2. Before a nontrivial edit, post a comment (or the issue body) with **scope** (files and
   directories you will touch, and what is out of scope), **risks**, and **verification
   steps**. If it changes a reviewed design rule, stop and use `design-change` first.
3. Read callers and `git log -p` history before removing a behaviour or guard.

## 2. Workspace

```bash
git clone https://github.com/williamzujkowski/daemon-zero.git <your-dir>   # or: git worktree add
cd <your-dir> && git checkout -b <branch> origin/main
pnpm install --frozen-lockfile        # a real node_modules of its own, never through a symlink
```

- Branch names: `feat/m<N>-<slug>` for milestone work, otherwise a Conventional Commits
  type and `<slug>`: `feat/`, `fix/`, `chore/`, `ci/`, `docs/`, `test/`, `refactor/`,
  `build/`, `perf/` (AGENTS.md, "Git and GitHub workflow").
- Never install through a symlinked `node_modules`; never run git in another agent's tree
  (docs/AGENT-WORKFLOW.md, "The shared node_modules hazard").
- Unique `/tmp` names (`/tmp/<agent>-<issue>-...`); delete only your own.

## 3. Reproduce, then pin it with a test

1. Reproduce the bug: a failing spec, a script run, or a watched session
   (AGENTS.md, "Watch the real app"; TESTING.md, "Live browser sessions").
2. Write the focused regression test **first** and run it on the unfixed code:
   `node_modules/.bin/vitest run --coverage.enabled=false tests/<spec>.spec.ts`
   Record the failing assertion text. That output goes in the PR ("fail-without" evidence).
3. Fix, and rerun until it passes. Check error paths and boundaries.
4. For a mutation-style guard (a check that should catch a mistake), break the subject on
   purpose, show the test fails, then restore it (`git diff` empty for that file).

## 4. Respect the gates

- Files at most 400 lines, functions at most 50 (tests exempt from the function limit).
- New behaviour has tests; coverage floors in `vitest.config.mts` hold.
- Never weaken a gate. A wrong gate or a raised test limit goes in a separate commit
  labelled as such, with the reason; for test time limits apply TESTING.md, "Test runtime
  budget (#505)": raise only when nothing is left to make cheaper, and cite the hosted
  median and maximum (the #686 rule).
- New sim-heavy spec? Read "Test runtime budget" for memoised runs, worker runs and the
  shard list before writing it.
- Docs that describe what you changed are updated in the same PR.

## 5. Verify

```bash
make typecheck lint validate          # fast; run first
make test                             # unit suite with coverage
make sim                              # if content or engine pacing could move
make verify                           # the full local gate (~45-60 min on a busy machine)
make e2e                              # UI or app changes; takes an e2e slot by itself
```

Known local failures (label them, never hide them):

- `tests/audio-assets.spec.ts` fails where the container's `ffprobe` is not the
  `mise.toml` pin (TESTING.md, "Running it" under audio). In CI it runs in `checks` with the
  pinned ffmpeg. Say "local make verify reached audio-assets' known ffprobe failure; hosted
  CI is the full-suite gate".
- Playwright: if it reports a missing browser revision, the machine's browser directory
  holds another revision. Install the pinned one into a private directory and run with it:
  `PLAYWRIGHT_BROWSERS_PATH=/tmp/<agent>-pw env -u PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD pnpm exec playwright install chromium`,
  then the same `PLAYWRIGHT_BROWSERS_PATH` on each run. Never write into a shared browser
  directory. Say which browser and revision ran.
- `Unable to resolve module expo ...` after a lockfile move: `pnpm exec expo export --platform web --clear` once (AGENTS.md).

If a command could not run, say so and why. Never claim what you did not run.

## 6. Commit

- Conventional Commits, small commits. One labelled commit for any limit or gate change,
  and for a sim re-pin (`content-balance-change`).
- If your harness requires attribution trailers, add them as it specifies, for example:

  ```
  Co-Authored-By: <model name> <noreply@<vendor>>
  ```

- Push your branch only. No force-push to a shared branch; no history rewrite on `main`.

## 7. Open the PR

`gh pr create` with `.github/pull_request_template.md`, or the REST pulls endpoint, which
AGENTS.md ("Git and GitHub workflow") allows as an alternative, for example where GraphQL
is unavailable:

```bash
gh api repos/williamzujkowski/daemon-zero/pulls -f title='fix: ...' -f head=<branch> \
  -f base=main -F body=@/tmp/<agent>-pr-body.md --jq '.number, .head.sha'
```

The body follows the template and holds:

- "What and why" with `Fixes #<issue>` (or `Refs`), and "Agent-authored (implementer
  agent, orchestrator: <model>)".
- **Fail-without evidence**: a table of each test or mutation and what failed without the
  change.
- **Verification**: commands, head SHA, observed results, and the tail of `make verify`
  (or what stopped it). Label checks left to hosted CI and anything not run. Name the kind
  of evidence: unit fixture, headless browser, emulator, device, human playtest.
- Checklist ticked honestly; unticked items explained.
- Any footer your harness requires (for example a generated-by line and a session link).

## 8. After opening

- Watch the head's checks (`ci-triage` if red). Do not re-run to mask a failure.
- Request two independent reviewers (`review-pr`). Answer each finding with a commit (and
  a regression test where it fits) or a recorded rationale the reviewer accepts.
- After each new head, post a short update comment: new head SHA, commits, what changed,
  fail-without evidence for each fix, hosted run ids. Reviewers re-confirm that head.
- Nonblocking findings you do not fix go to a follow-up issue, linked from the PR.
- Merging is a separate step (`merge-pr`), done only when the merge gate holds.
- Remove your worktree and `/tmp` files when the PR is merged or closed.
