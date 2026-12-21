/**
 * The dependency review gate: it reviews every pull request's dependency changes for advisories and disallowed licenses,
 * and `verify` fails without it. Kept from the retired node-forge attestation spec (#809, maintainer decision 7882082640),
 * which also guarded these settings; no license allowance remains. Parsed as YAML, so a value moved into a comment, a
 * changed `if` or a shortened deny list fails here (#847 supply-chain review N2).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { z } from 'zod';

const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

const Step = z.looseObject({ name: z.string().optional(), uses: z.string().optional(), if: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional() });
const Workflow = z.looseObject({
  on: z.unknown(),
  jobs: z.record(z.string(), z.looseObject({ steps: z.array(Step) })),
});

/** Copyleft and source-available licenses that AGENTS.md rules out, in the order the workflow lists them. */
const DENIED = ['GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-only', 'GPL-3.0-or-later', 'AGPL-3.0-only', 'AGPL-3.0-or-later',
  'LGPL-2.1-only', 'LGPL-2.1-or-later', 'LGPL-3.0-only', 'LGPL-3.0-or-later', 'SSPL-1.0', 'BUSL-1.1'];

it('runs the review on every pull request with the full license and advisory gates, and no allowance', () => {
  const text = readFileSync('.github/workflows/dependency-review.yml', 'utf8');
  const workflow = Workflow.parse(load(text));
  expect(workflow.on).toEqual({ workflow_call: null });
  expect(text).not.toMatch(/^concurrency:/m);
  expect(text).not.toContain('continue-on-error');
  const reviews = Object.values(workflow.jobs).flatMap((job) => job.steps)
    .filter((step) => step.uses?.startsWith('actions/dependency-review-action@') === true);
  expect(reviews).toHaveLength(1);
  const review = reviews[0];
  // In a called workflow the event is the caller's: `ci` runs on pull_request, so this runs the review on every PR.
  expect(review?.if).toBe("github.event_name == 'pull_request'");
  expect(review?.with).toEqual({
    'fail-on-severity': 'moderate',
    'fail-on-scopes': 'runtime, development',
    'deny-licenses': DENIED.join(', '),
    'comment-summary-in-pr': 'never',
  });
});

it('keeps verify failing without the review, and the security and SBOM steps in ci', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  expect(ci).toMatch(/needs: \[checks, unit, unit-coverage, e2e, pages, dependency-review, android-release-emulator\]/);
  expect(ci).toContain('if [[ "$DEPENDENCY_REVIEW" != success ]]; then');
  expect(ci).toContain('if [[ "$ANDROID_RELEASE" != success ]]; then');
  expect(ci).toMatch(/^ {2}dependency-review:\n {4}name: dependency review\n {4}uses: \.\/\.github\/workflows\/dependency-review\.yml$/m);
  expect(ci).toContain('run: make security');
  expect(ci).toContain('run: make sbom');
});
