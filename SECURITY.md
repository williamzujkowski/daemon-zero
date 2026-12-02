# Security

## Posture

DAEMON // 0 is an offline single-player game. By design it has:

- no network calls, accounts, analytics or telemetry;
- no secrets at runtime;
- one untrusted input: pasted save codes, which are size-limited, schema-validated and reconciled before use (`src/engine/save.ts`).

Any change that adds network access, a third-party SDK or data collection needs an explicit decision by the maintainer and an update to this file.

## Supply chain

- Exact dependency versions and a committed lockfile; installs use `--frozen-lockfile`.
- Transitive security fixes use scoped exact overrides in `pnpm-workspace.yaml` while upstream dependency ranges still allow vulnerable versions. Separate `ws` overrides preserve the two major versions used by the toolchain.
- Forge 1.4.4 is used under the upstream BSD-3-Clause option. Retain the Forge copyright, BSD terms and disclaimer on redistribution. Required CI binds this choice to the frozen registry integrity and the original LICENSE and validates the exact dependency-review graph. Vulnerability checks still apply to Forge. [Upstream grant](https://github.com/digitalbazaar/forge/blob/7437e75874da8b4cffaf19ab0345696b7b2b1f31/LICENSE)
- pnpm does not run dependency build scripts unless a package is explicitly allowed (`allowBuilds` in `pnpm-workspace.yaml`), and an install fails on a build script nobody has decided about (`strictDepBuilds`).
- pnpm refuses versions published less than one day ago (`minimumReleaseAge`), on resolution and when verifying the committed lockfile, and refuses transitive dependencies from git or tarball URLs (`blockExoticSubdeps`). An exception is one exact version with a dated comment.
- Tool versions (Node, pnpm, scanners) are pinned in `mise.toml`.
- GitHub Actions are pinned by full commit SHA.
- `make security` runs `pnpm audit` (fails on high or critical), `gitleaks`, `osv-scanner` and `trivy`; `make sbom` writes a CycloneDX SBOM.
- Dependabot proposes updates weekly; updates go through the same gates as any other change.

## Secrets

Signing keys and store credentials (M6) are provided through environment variables or EAS secrets and are never committed. `gitleaks` runs in CI.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository. Please do not file public issues for security problems.
