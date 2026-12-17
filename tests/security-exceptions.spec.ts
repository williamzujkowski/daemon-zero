/**
 * Security-scan exceptions stay scoped, paired across scanners, and expire on their reviewed date. Every pnpm audit ignore
 * has a dated osv-scanner entry, and a .trivyignore entry for the same flaw as an osv entry expires on the same day.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

interface OsvException { until: number; reason: string }

/** `[[IgnoredVulns]]` blocks from osv-scanner.toml as id -> ignoreUntil (ms) and reason. */
function osvExceptions(text: string): Map<string, OsvException> {
  const found = new Map<string, OsvException>();
  for (const block of text.split('[[IgnoredVulns]]').slice(1)) {
    const id = /^id\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const until = /^ignoreUntil\s*=\s*(\S+)/m.exec(block)?.[1];
    expect(id, 'every osv exception names an id').toBeDefined();
    expect(until, `osv exception ${String(id)} has an ignoreUntil date`).toBeDefined();
    found.set(String(id), { until: Date.parse(String(until)), reason: /^reason\s*=\s*"([^"]*)"/m.exec(block)?.[1] ?? '' });
  }
  return found;
}

// pnpm reads more keys from this file; only the audit exceptions matter here, and they must be a list of ids.
const Workspace = z.object({
  auditConfig: z.object({ ignoreGhsas: z.array(z.string()).nullish() }).nullish(),
}).nullish();

/**
 * GHSA ids listed under auditConfig.ignoreGhsas in pnpm-workspace.yaml, read as YAML so a flow-style list
 * (`ignoreGhsas: [GHSA-...]`) or another key between the two counts too (#777).
 */
function pnpmIgnoredGhsas(text: string): string[] {
  // js-yaml refuses a file with no document at all; such a file holds no exceptions.
  if (!/^[ \t]*[^#\s]/m.test(text)) return [];
  return Workspace.parse(load(text))?.auditConfig?.ignoreGhsas ?? [];
}

/** .trivyignore entries as id and the raw `exp:` field (undefined when missing). */
function trivyEntries(text: string): { id: string; exp: string | undefined }[] {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#')).map((entry) => {
    const [id, exp] = entry.split(/\s+/);
    return { id: id ?? '', exp };
  });
}

const day = (ms: number): string => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : 'invalid');

/**
 * .trivyignore entries whose expiry differs from that of the osv entry for the same flaw: one with the same id, or one whose
 * reason names the trivy id (trivy often lists a flaw by CVE that osv lists by GHSA). A trivy entry for a finding osv does
 * not scan (a misconfiguration, a non-npm lockfile) has no osv entry and is not paired.
 */
function trivyDateProblems(trivy: string, osv: string): string[] {
  const exceptions = [...osvExceptions(osv)];
  return trivyEntries(trivy).flatMap(({ id, exp }) => {
    const trivyDay = day(Date.parse(String(exp).replace(/^exp:/, '')));
    return exceptions.filter(([osvId, { reason }]) => osvId === id || reason.split(/[^\w-]+/).includes(id))
      .filter(([, { until }]) => day(until) !== trivyDay)
      .map(([osvId, { until }]) => `${id} in .trivyignore expires ${trivyDay}, but osv ${osvId} expires ${day(until)}`);
  });
}

describe('the exception files', () => {
  it('lists every pnpm audit exception in osv-scanner.toml with an expiry', () => {
    const osv = osvExceptions(readFileSync('osv-scanner.toml', 'utf8'));
    for (const id of pnpmIgnoredGhsas(readFileSync('pnpm-workspace.yaml', 'utf8'))) {
      expect(osv.has(id), `${id} is ignored by pnpm audit but has no dated osv-scanner entry`).toBe(true);
    }
  });

  it('gives a .trivyignore entry the same expiry as the osv entry for the same flaw', () => {
    expect(trivyDateProblems(readFileSync('.trivyignore', 'utf8'), readFileSync('osv-scanner.toml', 'utf8'))).toEqual([]);
  });

  it('fails once a security exception passes its reviewed expiry date', () => {
    for (const [id, { until }] of osvExceptions(readFileSync('osv-scanner.toml', 'utf8'))) {
      expect(Number.isFinite(until), `${id} has a parseable ignoreUntil`).toBe(true);
      // Wall-clock read is deliberate: this test exists to make a stale exception fail.
      expect(Date.now() < until, `${id} expired; re-review it or remove it (docs/REVIEW-CURRENCY-2026-11-16.md)`).toBe(true);
    }
  });

  it('keeps exceptions few and specific', () => {
    const osv = osvExceptions(readFileSync('osv-scanner.toml', 'utf8'));
    expect(osv.size).toBeLessThanOrEqual(3);
    for (const id of osv.keys()) expect(id).toMatch(/^(GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}|CVE-\d{4}-\d+)$/);
  });

  it('gives every .trivyignore entry an expiry that has not passed', () => {
    const entries = trivyEntries(readFileSync('.trivyignore', 'utf8'));
    expect(entries.length).toBeLessThanOrEqual(3);
    for (const { id, exp } of entries) {
      expect(exp?.startsWith('exp:'), `${id} in .trivyignore has an exp: date`).toBe(true);
      const until = Date.parse(String(exp).slice(4));
      expect(Number.isFinite(until) && Date.now() < until, `${id} in .trivyignore expired`).toBe(true);
    }
  });
});

describe('the parsers catch their mistakes', () => {
  const osv = (id: string, until: string, reason: string): string =>
    `# header\n[[IgnoredVulns]]\nid = "${id}"\nignoreUntil = ${until}\nreason = "${reason}"\n`;

  it('reads pnpm audit ignores in block and flow style, past other keys, and none when absent (#777)', () => {
    expect(pnpmIgnoredGhsas('auditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n')).toEqual(['GHSA-aaaa-bbbb-cccc']);
    expect(pnpmIgnoredGhsas('packages: []\nauditConfig:\n  ignoreGhsas: [GHSA-aaaa-bbbb-cccc, GHSA-dddd-eeee-ffff]\n'))
      .toEqual(['GHSA-aaaa-bbbb-cccc', 'GHSA-dddd-eeee-ffff']);
    expect(pnpmIgnoredGhsas('auditConfig:\n  ignoreCves: []\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n')).toEqual(['GHSA-aaaa-bbbb-cccc']);
    expect(pnpmIgnoredGhsas('# only comments\n')).toEqual([]);
    expect(pnpmIgnoredGhsas('overrides:\n  a: 1\n')).toEqual([]);
  });

  it('refuses an ignoreGhsas that is not a list of ids rather than reading it as empty', () => {
    expect(() => pnpmIgnoredGhsas('auditConfig:\n  ignoreGhsas: GHSA-aaaa-bbbb-cccc\n')).toThrow();
  });

  it('reads osv ids, dates and reasons', () => {
    const found = osvExceptions(osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'trivy: CVE-2026-1'));
    expect([...found]).toEqual([['GHSA-aaaa-bbbb-cccc', { until: Date.parse('2027-01-16T00:00:00Z'), reason: 'trivy: CVE-2026-1' }]]);
  });

  it('pairs a trivy entry with its osv entry by id or by the osv reason, and finds a different date (#777)', () => {
    const named = osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'picomatch; CVE-2026-112366 still listed');
    expect(trivyDateProblems('# c\nCVE-2026-112366 exp:2027-01-16\n', named)).toEqual([]);
    expect(trivyDateProblems('CVE-2026-112366 exp:2027-02-16\n', named))
      .toEqual(['CVE-2026-112366 in .trivyignore expires 2027-02-16, but osv GHSA-aaaa-bbbb-cccc expires 2027-01-16']);
    expect(trivyDateProblems('CVE-2026-1 exp:2027-02-16\n', osv('CVE-2026-1', '2027-01-16T00:00:00Z', 'x')))
      .toEqual(['CVE-2026-1 in .trivyignore expires 2027-02-16, but osv CVE-2026-1 expires 2027-01-16']);
    expect(trivyDateProblems('CVE-2026-11 exp:2027-02-16\n', named), 'a prefix of a named id is not that id').toEqual([]);
    expect(trivyDateProblems('CVE-2026-1\n', osv('CVE-2026-1', '2027-01-16T00:00:00Z', 'x')))
      .toEqual(['CVE-2026-1 in .trivyignore expires invalid, but osv CVE-2026-1 expires 2027-01-16']);
  });

  it('leaves a trivy-only entry unpaired', () => {
    expect(trivyDateProblems('AVD-DS-0002 exp:2027-02-16\n', osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'x'))).toEqual([]);
  });
});
