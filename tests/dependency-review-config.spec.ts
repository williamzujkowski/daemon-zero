/**
 * The dependency review gate: it reviews every pull request's dependency changes for advisories and disallowed licenses,
 * and `verify` fails without it. Kept from the retired node-forge attestation spec (#809, maintainer decision 7882082640),
 * which also guarded these settings; no license allowance remains.
 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps the license and advisory gates and the protected verify wiring', () => {
  const workflow = readFileSync('.github/workflows/dependency-review.yml', 'utf8');
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  expect(workflow).toMatch(/^on:\n {2}workflow_call:\s*$/m);
  expect(workflow).not.toMatch(/^concurrency:/m);
  expect(workflow).not.toContain('continue-on-error:');
  expect(workflow).toMatch(/fail-on-severity: moderate/);
  expect(workflow).toMatch(/fail-on-scopes: runtime, development/);
  expect(workflow).toMatch(/deny-licenses: GPL-2\.0-only, .+AGPL-3\.0-only/);
  // A name-based allowance needs its own maintainer decision and proof; the node-forge one was retired with it.
  expect(workflow).not.toContain('allow-dependencies-licenses');
  expect(ci).toMatch(/needs: \[checks, unit, unit-coverage, e2e, pages, dependency-review, android-release-emulator\]/);
  expect(ci).toContain('if [[ "$DEPENDENCY_REVIEW" != success ]]; then');
  expect(ci).toContain('if [[ "$ANDROID_RELEASE" != success ]]; then');
  expect(ci).toContain('run: make security');
  expect(ci).toContain('run: make sbom');
});
