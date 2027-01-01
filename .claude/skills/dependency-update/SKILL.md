---
name: dependency-update
description: Use when a daemon-zero change adds, bumps or removes an npm package, a GitHub Action pin, an override or a toolchain pin, and when reviewing or refreshing a Dependabot PR. Covers exact pins, expo install, pnpm's minimumReleaseAge and build-script allow-list, lockfile review, held-back versions, update-branch through REST, and the supply-chain checks.
---

# Update a dependency

Rules: AGENTS.md "Code standards" (Dependencies) and "Things that will waste your time"
(TypeScript, Node, React and Expo pins; pnpm settings; the two-document lockfile).
Held-back versions and their blockers: `docs/REVIEW-CURRENCY-2026-11-16.md`. Lockfile
changes are sequenced (docs/AGENT-WORKFLOW.md, "Keep serial").

## 1. Before you bump

- Is the version held back on purpose? TypeScript stays on 6.0.x; React, React DOM and
  every `expo-*` / React Native package follow the Expo SDK (`npx expo install --check`),
  not npm `latest`; JDK 21 and async-storage 2.2.0 have recorded blockers. Re-check the
  recorded blocker (the commands are in AGENTS.md) before moving one.
- Verify the package from primary evidence: the registry entry
  (`npm view <pkg>@<ver> dist.integrity time license repository`), its repository,
  provenance or trusted publishing where offered, and an MIT-compatible license.
- Resolve versions from the registry; never type them from memory or from `reference/`.

## 2. Make the change (in a directory with its own real node_modules)

Never install through a symlinked `node_modules` (docs/AGENT-WORKFLOW.md).

```bash
pnpm add -E <pkg>@<version>          # or: pnpm add -D -E ...
npx expo install <expo-coupled-pkg>  # anything Expo-coupled, so the SDK picks the version
pnpm install --frozen-lockfile       # must pass on the committed lockfile
```

- Exact versions only in `package.json` (no `^` or `~`).
- **Published less than a day ago?** pnpm refuses it (`minimumReleaseAge: 1440`, checked
  against the lockfile on every install). Wait, or add that exact version to
  `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` with a dated comment. Never set the
  age to 0.
- **A new build script?** `strictDepBuilds` fails the install. Allow it explicitly, one by
  one, under `allowBuilds` (`<name>: true`) with a comment on why, or `false` if it is not
  needed.
- Never hand-edit `pnpm-lock.yaml` (two YAML documents: the pnpm boot document, then the
  project lockfile). Let pnpm write both and commit them.
- **Audit exceptions are maintainer decisions.** They live in three files that must agree:
  `osv-scanner.toml` (`[[IgnoredVulns]]` with `ignoreUntil`), `.trivyignore` (`exp:`) and
  `pnpm-workspace.yaml` (`auditConfig.ignoreGhsas`); each file's header calls them
  "dated, maintainer-approved". `tests/security-exceptions.spec.ts` checks that every pnpm
  audit ignore (`auditConfig.ignoreGhsas` or pnpm 12's `audit.ignore`) has a dated osv entry,
  that a `.trivyignore` entry for the same flaw as an osv entry (same id, or named in the osv
  `reason`) has the same expiry day, and fails once one passes its expiry. It fails closed on
  what it cannot read: YAML merge keys (in lists too), unknown `auditConfig`/`audit` sub-keys,
  an audit level pnpm does not accept or several documents in `pnpm-workspace.yaml`; any osv
  entry line other than `id`, an unquoted TOML date `ignoreUntil` (a day that exists; #835) and a one-line
  `reason = "..."` without escapes; and two osv blocks with one id (#782). The Makefile's
  `--audit-level=high` overrides `audit.level` and `auditLevel` (checked with pnpm 12.21.0 on
  #782). Adding, extending or widening
  an exception needs the maintainer's explicit approval, recorded on the issue with the
  reason, the advisory ids and the expiry; an agent never does it on its own authority
  (AGENTS.md: no security tooling change without explicit instruction).
- **An expired exception** (that spec or a scanner failing on the date) means stop and ask
  the maintainer, with the advisory and whether a fixed release now exists. Never renew the
  date yourself, and never remove the expiry. Removing an exception because a fixed
  version landed is a dependency change like any other, reviewed in its own PR.
- `overrides` in `pnpm-workspace.yaml` pin patched versions for advisories; change one only
  with its advisory ids and reason in the comment beside it.
- GitHub Actions are pinned by full commit SHA with the tag in a comment; check the SHA
  against the tag with `git ls-remote https://github.com/<owner>/<action>`.
- A new action, and every bump of one (a Dependabot PR included), is read first: `STEP_ACTIONS` in
  `tests/ci-step-actions.ts` lists what each step action caches and the commit that was read
  (TESTING.md, "Gradle download cache"; #759, #835). An unlisted action, or a step at another
  commit, fails `tests/ci-spec-split.spec.ts`. Read the new commit's `action.yml` and sources for a
  cache that is added or turned on, then move the commit in `STEP_ACTIONS` in the same PR, saying
  what you read. For a `jdx/mise-action` bump, also confirm that every cache save in the new
  commit is still behind `cache_save`, since the spec trusts that input to stop every save outside
  a push to `main`. Read both the action's src/index.ts (at the commit read for #833: lines 125,
  843 and 1762) and its built dist/index.js, which is the file the runner executes (#840).

## 3. Review the lockfile diff

- Compare the `packages:` keys of `main` and the head: list every added, removed and
  changed transitive package, not only the direct bump. Explain anything unexpected.
- The boot document's pnpm version is unchanged unless pnpm itself is the bump.
- Each new version's publish time satisfies `minimumReleaseAge`.

## 4. Checks

```bash
make verify                      # full gate (hosted CI if the container cannot finish it)
make security                    # pnpm audit, gitleaks, osv-scanner, trivy (mise tools)
make sbom                        # when the shipped inventory changes
pnpm exec expo export --platform web --clear   # once, if Metro's cache points at old paths
```

- A new lockfile scanner is proved against a known-vulnerable package first
  (`docs/REVIEW-CURRENCY-2026-11-16.md`, S1).
- A Playwright bump: run `make e2e`, and `make e2e-atlas-aria` if the ARIA baseline moves
  (review that diff).
- Native or Expo bumps: the hosted Android release emulator leg must pass, and the
  permission table in RELEASE.md must still match (`tests/release-permissions.spec.ts`).
- The hosted `dependency review` job checks licenses and advisories on every PR.

## 5. Dependabot PRs

- Dependabot opens grouped PRs weekly after a 3-day cooldown (`.github/dependabot.yml`).
  Review them like any PR (`review-pr`), with the checks above, in a copy with its own
  `node_modules` (`pnpm install --frozen-lockfile`).
- Its version updates of `react`, `react-dom`, `react-native` and `react-native-web` (#810)
  are patches only (they follow the Expo SDK; judge a patch against `npx expo install --check`).
  A security update can still propose a minor or major of them: the `update-types` ignores do
  not apply to security updates (Dependabot's `common/lib/dependabot/config/ignore_condition.rb`
  returns no ignored versions when `security_updates_only`; only an ignore's `versions` list
  would, and these have none). Judge such a PR against `npx expo install --check` too, and say
  in the review when the fix needs a version the SDK does not pin (#791). It bumps every
  `github/codeql-action` step in one PR, since init and analyze must match (#788;
  `tests/dependabot-config.spec.ts`).
- When `main` moved and the PR is in the set being merged, bring the branch up to date
  through REST, not a local rebase (a merge commit stops Dependabot's own rebases of that
  PR, so do it only when you are about to merge it):

  ```bash
  gh api -X PUT repos/williamzujkowski/daemon-zero/pulls/<n>/update-branch -f expected_head_sha=<head>
  ```

  Two lockfile PRs: merge one, update the other, re-run a frozen install on its new head,
  and have its reviewers re-confirm before merging it.
