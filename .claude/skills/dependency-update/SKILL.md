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
- Overrides and audit exceptions in `pnpm-workspace.yaml` / `osv-scanner.toml` are
  security settings: change them only with the reason, the advisory ids and, for
  exceptions, a dated expiry (`tests/security-exceptions.spec.ts` checks them).
- GitHub Actions are pinned by full commit SHA with the tag in a comment; check the SHA
  against the tag with `git ls-remote https://github.com/<owner>/<action>`.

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
- When `main` moved, bring the branch up to date through REST, not a local rebase:

  ```bash
  gh api -X PUT repos/williamzujkowski/daemon-zero/pulls/<n>/update-branch -f expected_head_sha=<head>
  ```

  Two lockfile PRs: merge one, update the other, re-run a frozen install on its new head,
  and have its reviewers re-confirm before merging it.
