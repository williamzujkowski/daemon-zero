# Agent workflow: parallel work and shared state

How several agents work on this repository at once without colliding. It adds no rule:
the rules are in [AGENTS.md](../AGENTS.md), and the step-by-step runbooks are the skills
under `.claude/skills/` (listed in AGENTS.md, "Skills and runbooks"). This page says
which of those steps may run side by side and which must wait for each other.

## Run in parallel

- **The implementer and both reviewers of different PRs.** Review of PR A runs while
  PR B is implemented. A reviewer never reviews a diff it wrote, and an implementer
  never reviews its own PR.
- **The two reviewers of one PR.** Each has its own lens (AGENTS.md, "Review and
  decision records"), its own fresh context and its own `/tmp` copy of the head. Neither
  waits for the other or reads the other's record before posting its own.
- **Independent PRs split by directory ownership.** Use the table in AGENTS.md,
  "Multi-agent split". Two PRs that touch disjoint owned directories can be built,
  reviewed and CI-tested at the same time. They still merge one at a time (below).
- **Design review and unrelated implementation.** Two design reviewers can work on a
  spec revision while an implementer works on a different, already-approved issue.
- **Browser suites in different checkouts.** `make e2e`, `e2e-pages`, `e2e-live`,
  `e2e-live-pages` and `e2e-audio` each take a slot through `scripts/e2e-lock.sh`:
  up to `DAEMON_E2E_SLOTS` (default 3) at once, each on its own port, the next one
  waiting. A bare `pnpm exec playwright test` must be wrapped:
  `bash scripts/e2e-lock.sh pnpm exec playwright test ...`. See TESTING.md, "Live
  browser sessions".
- **Unit tests.** CI already splits the unit suite and both browser suites (E2E and
  Pages) into shards that run as parallel jobs (TESTING.md, "What CI runs"). The counts
  are the job matrices in `.github/workflows/ci.yml`; the unit count is `UNIT_SHARD_COUNT`
  in `tests/shard-balance.mts`, which `tests/ci-spec-split.spec.ts` holds the workflow to. While iterating, run only the specs you need with
  `node_modules/.bin/vitest run --coverage.enabled=false <spec>...`. The Definition of
  done still applies (`make verify` and its tail in the PR); see
  `.claude/skills/implement-change/SKILL.md` for labelling known local failures.
- **Read-only GitHub queries.** Reviewers read PRs, comments, runs and job logs
  themselves, within rate limits.

## Keep serial

- **Merges.** One at a time (AGENTS.md, "Merge gate"). After each merge, refresh the next PR in
  the coordinated set of agent PRs from `main` (`PUT /pulls/<n>/update-branch`, or a
  merge of `origin/main` into the branch), let current-head CI rerun, and get each
  reviewer's re-confirmation of the new head before it merges (AGENTS.md, "Merge gate";
  `.claude/skills/merge-pr/SKILL.md`). Do not update Dependabot PRs or other people's PRs
  that are not about to merge. An implementer whose branch was updated fetches before the
  next commit and pushes normally; never force-push to reconcile.
  Branch protection requires an up-to-date `verify`, so a second merge on a stale base
  is refused anyway.
- **Stacked PRs.** A PR built on another PR's branch waits for that one to merge, then
  is retargeted to `main` and refreshed.
- **Anything touching `SCHEMA_VERSION`.** Two PRs that both bump it collide in
  `src/engine/state.ts` and `MIGRATIONS` in `src/engine/save.ts`, and the second must
  take the next number with its own migration. Sequence them: start the second only
  from a `main` that holds the first (`.claude/skills/save-schema-change/SKILL.md`).
- **The same files.** Two PRs that edit the same file, or the same doc table
  (`docs/BALANCE.md`, `tests/shard-measurements.json`, `tests/shard-balance.mts`),
  are sequenced, the second rebuilt on the first. Pins in `tests/sim*.spec.ts` count as
  the same file for every content or engine change that moves the sim.
- **`pnpm-lock.yaml`.** Dependency changes are sequenced: the second PR updates from
  `main` and re-runs a frozen install before review (`.claude/skills/dependency-update/SKILL.md`).
- **GitHub polling.** For coordinated work, one agent (the orchestrator) owns polling
  of check runs and merge state and shares commit-bound snapshots (head SHA, base SHA,
  run ids) with the others (AGENTS.md, "Git and GitHub workflow"). Back off on
  long-running checks and honour rate-limit answers.
- **Design before implementation.** A change to a reviewed design rule is implemented
  only after two approvals of the same concrete revision
  (`.claude/skills/design-change/SKILL.md`).

## Workspaces

- **One worktree or clone per implementer**, under a directory of its own, on its own
  branch. Never run git in another agent's worktree or in a shared main checkout.
- **One `/tmp` name per agent and task.** Prefix every temporary path with your agent
  name and the PR or issue number (`/tmp/<agent>-pr760/`, `/tmp/<agent>-pr760.tar.gz`).
  Delete only paths you created; never delete another agent's.
- **Reviewers use a fresh copy of the exact head**, from
  `gh api repos/williamzujkowski/daemon-zero/tarball/<sha>`, not a git checkout and
  not the implementer's tree.
- **Two runs in the same checkout collide.** They share `dist/`, `test-results/` and
  `coverage/`. Run one suite per checkout at a time.
- **Keep disk free.** Remove your copies, `dist/` and `test-results/` when done.

## The shared node_modules hazard

A machine may keep one installed `node_modules` that read-only copies link to, to save
time and disk. pnpm writes through that link: an install in a directory whose
`node_modules` is a symlink rewrites the shared top-level links and `.bin` shims to point
into that directory, and every other agent's runs break when it is deleted.

- **Never run an installing command** (`pnpm install`, `pnpm add`, `npm install`,
  `npx expo install`, `pnpm dlx` into the project) in a directory whose `node_modules`
  is a symlink. That includes worktrees.
- **Need an install? Give that directory its own real `node_modules`**:
  `rm <dir>/node_modules` (the link only), then `pnpm install --frozen-lockfile` there,
  with pnpm's store and caches under your own `/tmp` path if the home store is shared.
- **In a linked copy, call tools directly**: `node_modules/.bin/vitest`,
  `node_modules/.bin/tsc`, `node_modules/.bin/eslint`, with their caches under `/tmp`:
  vitest `--no-cache --fsModuleCache=false` (or `--fsModuleCachePath=/tmp/<you>-vitest`;
  `--no-cache` alone still writes `node_modules/.vitest-cache` through the link).
- **Some specs run pnpm themselves.** `tests/release-permissions.spec.ts` runs
  `scripts/android-permissions.sh`, which calls `pnpm exec expo-modules-autolinking` with
  whichever pnpm is on PATH. In a linked copy that rewrites the shared top-level links, `.bin` shims and
  `.modules.yaml` to point into the copy (#818). Do not run that spec, `make test` or
  `make verify` in a linked copy: give the copy a real install, or leave the spec to hosted CI.
- **If the shared links look wrong** (`ls -l node_modules/.bin/vitest` points into a
  `/tmp` copy or a worktree), stop and report it to whoever owns the install. Do not
  repair it from your copy.

## After an environment restart

Containers and sessions can be replaced mid-task. Agents resume; they do not restart
from memory.

1. Re-read state from GitHub, not from your notes: the issue and PR, their latest
   comments, the PR's live head SHA, `main`'s SHA and the head's check runs.
2. Re-create your workspace from the branch on GitHub (implementer) or the head's
   tarball (reviewer). Uncommitted local work is gone; pushed commits are not.
3. Re-check tool paths and the shared install (`node --version`, the `.bin` links)
   before running anything.
4. Results from before the restart count only if they are bound to a SHA that is still
   the live head. Otherwise run them again, and say which you re-ran.
