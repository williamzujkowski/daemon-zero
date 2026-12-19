/**
 * Security-scan exceptions stay scoped, paired across scanners, and expire on their reviewed date. Every pnpm audit ignore
 * (`auditConfig.ignoreGhsas` or `audit.ignore`) has a dated osv-scanner entry, and a .trivyignore entry for the same flaw as
 * an osv entry expires on the same day. A form the parsers cannot read fails rather than being skipped.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

interface OsvException { until: number; reason: string }

// The only lines an osv exception block may hold, so a form these regexes cannot read (a multi-line `"""` or literal `'...'`
// reason, an escaped quote, a quoted key, another key) fails instead of silently losing its pairing (#777).
const OSV_LINES = {
  id: /^[ \t]*id[ \t]*=[ \t]*"([^"\\\n]+)"[ \t]*(?:#.*|)$/,
  // The value is checked by tomlDate below (#782 N6): a quoted string is not a TOML date.
  until: /^[ \t]*ignoreUntil[ \t]*=[ \t]*([^\s#]+)[ \t]*(?:#.*|)$/,
  reason: /^[ \t]*reason[ \t]*=[ \t]*"([^"\\\n]*)"[ \t]*(?:#.*|)$/,
} as const;

/**
 * A TOML local date (`2027-01-16`) or date-time with `T` (`2027-01-16T00:00:00Z`, an offset or none, fractional seconds
 * allowed), which osv-scanner reads as a date. Checked in parts, as one regex it nests optional groups. The day must
 * exist and the clock and offset be in range (#835 N3): Date.parse moves 2027-02-30 to March, while osv-scanner refuses
 * it. A leap second (`:60`), which TOML allows, is refused here as Date.parse cannot read it.
 */
function tomlDate(value: string): boolean {
  const [date = '', time, ...rest] = value.split(/[Tt]/);
  // The day read back as written: a day past the month's end, or month 13, moves the date and so reads back differently.
  const [year = NaN, month = NaN, day = NaN] = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').map(Number) : [];
  const real = new Date(Date.UTC(year, month - 1, day));
  if (rest.length > 0 || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date) return false;
  if (time === undefined) return true;
  const zone = /(?:[Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/.exec(time)?.[0] ?? '';
  const [clock = '', fraction, ...more] = time.slice(0, time.length - zone.length).split('.');
  return more.length === 0 && /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(clock) && (fraction === undefined || /^\d+$/.test(fraction));
}

/** One `[[IgnoredVulns]]` block as id, expiry and reason; throws on a line it cannot read or a missing id or date. */
function osvBlock(block: string): [string, OsvException] {
  const values: Partial<Record<keyof typeof OSV_LINES, string>> = {};
  for (const line of block.split('\n').filter((text) => !/^[ \t]*(?:#.*|)$/.test(text))) {
    const key = (Object.keys(OSV_LINES) as (keyof typeof OSV_LINES)[]).find((name) => OSV_LINES[name].test(line));
    if (key === undefined) throw new Error(`osv-scanner.toml: line not read by this spec: ${line}`);
    if (values[key] !== undefined) throw new Error(`osv-scanner.toml: ${key} given twice in one block`);
    values[key] = OSV_LINES[key].exec(line)?.[1] ?? '';
    if (key === 'until' && !tomlDate(values[key])) throw new Error(`osv-scanner.toml: line not read by this spec: ${line}`);
  }
  if (values.id === undefined) throw new Error('every osv exception names an id');
  if (values.until === undefined) throw new Error(`osv exception ${values.id} has an ignoreUntil date`);
  return [values.id, { until: Date.parse(values.until), reason: values.reason ?? '' }];
}

/**
 * `[[IgnoredVulns]]` blocks from osv-scanner.toml as id -> ignoreUntil (ms) and reason. Two blocks with one id throw: a map
 * would keep only the last, hiding the first block's date and the count the limit below sees (#782 N5).
 */
function osvExceptions(text: string): Map<string, OsvException> {
  const [header = '', ...blocks] = text.replace(/\r\n?/g, '\n').split(/^\[\[IgnoredVulns\]\][ \t]*(?:#.*|)$/m);
  if (header.split('\n').some((line) => !/^[ \t]*(?:#.*|)$/.test(line))) throw new Error('osv-scanner.toml: content before the first [[IgnoredVulns]] not read by this spec');
  const entries = blocks.map(osvBlock);
  const ids = entries.map(([id]) => id);
  const twice = ids.find((id, at) => ids.indexOf(id) !== at);
  if (twice !== undefined) throw new Error(`osv-scanner.toml: ${twice} has more than one [[IgnoredVulns]] block`);
  return new Map(entries);
}

// The keys pnpm 12.21.0 turns into audit ignores (`pnpm config list --json` shows both as `audit.ignore`; `audit.ignore`
// wins when both are set). Strict, so an unknown or misspelt sub-key fails rather than being dropped. A level is one pnpm
// 12.21.0 accepts (it refuses any other); the Makefile's `--audit-level=high` overrides `audit.level` and `auditLevel`
// either way, checked with a real `pnpm audit` on a scratch project for #782 N8.
const AuditLevel = z.enum(['info', 'low', 'moderate', 'high', 'critical']);
const Workspace = z.object({
  auditConfig: z.strictObject({ ignoreGhsas: z.array(z.string()).nullish() }).nullish(),
  audit: z.strictObject({ ignore: z.array(z.string()).nullish(), level: AuditLevel.optional() }).nullish(),
  auditLevel: AuditLevel.optional(),
}).nullish();

/** True when a YAML merge key (`<<`) appears anywhere; pnpm resolves merges, so they are refused rather than resolved here. */
function hasMergeKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasMergeKey);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(([key, inner]) => key === '<<' || hasMergeKey(inner));
}

/**
 * Advisory ids pnpm audit ignores, from pnpm-workspace.yaml: `auditConfig.ignoreGhsas` and pnpm 12's `audit.ignore`. Read
 * as one YAML document (js-yaml throws on several), so a flow-style list, another key in between, an anchor or an alias
 * counts too; a merge key, an unknown sub-key or a value that is not a list of ids throws (#777).
 */
function pnpmIgnoredIds(text: string): string[] {
  // js-yaml refuses a file with no document at all; such a file holds no exceptions.
  if (!/^[ \t]*[^#\s]/m.test(text)) return [];
  const parsed = load(text);
  if (hasMergeKey(parsed)) throw new Error('pnpm-workspace.yaml: YAML merge keys (<<) are not read by this spec; write the keys out');
  const workspace = Workspace.parse(parsed);
  return [...(workspace?.auditConfig?.ignoreGhsas ?? []), ...(workspace?.audit?.ignore ?? [])];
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
    for (const id of pnpmIgnoredIds(readFileSync('pnpm-workspace.yaml', 'utf8'))) {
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

  it('reads pnpm audit ignores in block and flow style, past other keys, through an alias, and none when absent (#777)', () => {
    expect(pnpmIgnoredIds('auditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n')).toEqual(['GHSA-aaaa-bbbb-cccc']);
    expect(pnpmIgnoredIds('packages: []\nauditConfig:\n  ignoreGhsas: [GHSA-aaaa-bbbb-cccc, GHSA-dddd-eeee-ffff]\n'))
      .toEqual(['GHSA-aaaa-bbbb-cccc', 'GHSA-dddd-eeee-ffff']);
    expect(pnpmIgnoredIds('x: &ids [GHSA-aaaa-bbbb-cccc]\nauditConfig:\n  ignoreGhsas: *ids\n')).toEqual(['GHSA-aaaa-bbbb-cccc']);
    expect(pnpmIgnoredIds('# only comments\n')).toEqual([]);
    expect(pnpmIgnoredIds('overrides:\n  a: 1\n')).toEqual([]);
  });

  it('reads pnpm 12\'s own audit.ignore as well as auditConfig.ignoreGhsas (#781 B1)', () => {
    expect(pnpmIgnoredIds('audit:\n  ignore: [GHSA-aaaa-bbbb-cccc, CVE-2026-1]\n')).toEqual(['GHSA-aaaa-bbbb-cccc', 'CVE-2026-1']);
    expect(pnpmIgnoredIds('auditConfig:\n  ignoreGhsas: [GHSA-aaaa-bbbb-cccc]\naudit:\n  level: high\n  ignore: [GHSA-dddd-eeee-ffff]\n'))
      .toEqual(['GHSA-aaaa-bbbb-cccc', 'GHSA-dddd-eeee-ffff']);
  });

  it('refuses YAML merge keys anywhere, unknown audit sub-keys, several documents and non-list values (#781)', () => {
    expect(() => pnpmIgnoredIds('auditConfig:\n  <<: {ignoreGhsas: [GHSA-aaaa-bbbb-cccc]}\n')).toThrow(/merge keys/);
    expect(() => pnpmIgnoredIds('<<: {auditConfig: {ignoreGhsas: [GHSA-aaaa-bbbb-cccc]}}\n')).toThrow(/merge keys/);
    expect(() => pnpmIgnoredIds('base: &b {ignore: [GHSA-aaaa-bbbb-cccc]}\naudit:\n  <<: *b\n')).toThrow(/merge keys/);
    expect(() => pnpmIgnoredIds('auditConfig:\n  ignoreCves: [CVE-2026-1]\n')).toThrow();
    expect(() => pnpmIgnoredIds('audit:\n  ignoreGhsas: [GHSA-aaaa-bbbb-cccc]\n')).toThrow();
    expect(() => pnpmIgnoredIds('packages: []\n---\naudit:\n  ignore: [GHSA-aaaa-bbbb-cccc]\n')).toThrow();
    expect(() => pnpmIgnoredIds('auditConfig:\n  ignoreGhsas: []\nauditConfig:\n  ignoreGhsas: [GHSA-aaaa-bbbb-cccc]\n')).toThrow();
    expect(() => pnpmIgnoredIds('auditConfig:\n  ignoreGhsas: GHSA-aaaa-bbbb-cccc\n')).toThrow();
  });

  it('refuses a merge key inside a list, and an audit level pnpm does not accept (#782 N7, N8)', () => {
    expect(() => pnpmIgnoredIds('x:\n  - <<: {a: 1}\naudit:\n  ignore: [GHSA-aaaa-bbbb-cccc]\n')).toThrow(/merge keys/);
    expect(() => pnpmIgnoredIds('audit:\n  ignore:\n    - [{<<: {a: 1}}]\n')).toThrow(/merge keys/);
    for (const level of ['info', 'low', 'moderate', 'high', 'critical']) {
      expect(pnpmIgnoredIds(`audit:\n  level: ${level}\nauditLevel: ${level}\n`), level).toEqual([]);
    }
    for (const text of ['audit:\n  level: severe\n', 'audit:\n  level: High\n', 'auditLevel: none\n', 'auditLevel: 7\n']) {
      expect(() => pnpmIgnoredIds(text), text).toThrow();
    }
  });

  it('reads osv ids, dates and reasons', () => {
    const found = osvExceptions(`${osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'trivy: CVE-2026-1')}  # trailing comment\n`);
    expect([...found]).toEqual([['GHSA-aaaa-bbbb-cccc', { until: Date.parse('2027-01-16T00:00:00Z'), reason: 'trivy: CVE-2026-1' }]]);
  });

  it('refuses an osv line it cannot read rather than losing the reason or the date (#781 N2)', () => {
    const block = (line: string): string => `[[IgnoredVulns]]\nid = "GHSA-aaaa-bbbb-cccc"\nignoreUntil = 2027-01-16T00:00:00Z\n${line}\n`;
    for (const line of ['reason = """\nCVE-2026-112366\n"""', "reason = 'CVE-2026-112366'", 'reason = "a \\"q\\" CVE-2026-112366"',
      '"reason" = "CVE-2026-112366"', 'effectiveUntil = 2027-01-16T00:00:00Z', 'reason = "a"\nreason = "b"']) {
      expect(() => osvExceptions(block(line)), line).toThrow(/not read|twice/);
    }
    expect(() => osvExceptions('[[IgnoredVulns]]\nignoreUntil = 2027-01-16T00:00:00Z\n')).toThrow(/names an id/);
    expect(() => osvExceptions('[[IgnoredVulns]]\nid = "CVE-2026-1"\n')).toThrow(/ignoreUntil/);
    expect(() => osvExceptions('[PackageOverrides]\nname = "x"\n')).toThrow(/before the first/);
  });

  it('refuses a second block for one id, and a date that is not an unquoted TOML date (#782 N5, N6, N7)', () => {
    const one = osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'x');
    expect(() => osvExceptions(`${one}${one.replace('# header\n', '').replace('2027-01-16', '2020-01-01')}`)).toThrow(/more than one/);
    expect(osvExceptions(`${one}${osv('CVE-2026-1', '2027-01-16', 'y').replace('# header\n', '')}`).size).toBe(2);
    for (const until of ['2027-01-16', '2027-01-16T00:00:00Z', '2027-01-16T00:00:00+05:45', '2027-01-16T00:00:00.5z', '2027-01-16T00:00:00']) {
      expect(osvExceptions(osv('CVE-2026-1', until, 'x')).get('CVE-2026-1')?.until, until).toSatisfy(Number.isFinite);
    }
    for (const until of ['"2027-01-16"', "'2027-01-16'", '2027-1-16', '20270116', 'tomorrow', '2027-01-16T00:00Z', '2027-01-16x',
      '2027-01-16T00:00:00ZZ', '2027-01-16T00:00:00.', '2027-01-16T00:00:00.1.2', '2027-01-16T00:00:00T1', '2027-01-16T00:00:00+0545']) {
      expect(() => osvExceptions(osv('CVE-2026-1', until, 'x')), until).toThrow(/not read/);
    }
  });

  it('refuses a calendar day or clock time that does not exist (#835 N3)', () => {
    for (const until of ['2028-02-29', '2000-02-29', '2027-12-31T23:59:59-12:00', '2027-04-30T00:00:00+23:59']) {
      expect(osvExceptions(osv('CVE-2026-1', until, 'x')).get('CVE-2026-1')?.until, until).toSatisfy(Number.isFinite);
    }
    // Date.parse would read 2027-02-30 as 2027-03-02; osv-scanner's TOML parser refuses it. A leap second (:60) is refused too.
    for (const until of ['2027-02-29', '1900-02-29', '2027-02-30', '2027-04-31', '2027-13-01', '2027-00-10', '2027-01-00',
      '2027-01-16T24:00:00Z', '2027-01-16T23:60:00Z', '2027-01-16T23:59:60Z', '2027-01-16T00:00:00+24:00', '2027-01-16T00:00:00-05:60']) {
      expect(() => osvExceptions(osv('CVE-2026-1', until, 'x')), until).toThrow(/not read/);
    }
  });

  it('reads a CRLF file as it reads the same file with LF line ends (#782 N7)', () => {
    const text = `${osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'trivy: CVE-2026-1')}  # c\n`;
    expect([...osvExceptions(text.replace(/\n/g, '\r\n'))]).toEqual([...osvExceptions(text)]);
  });

  it('pairs a trivy entry with its osv entry by id or by the osv reason, and finds a different date (#777)', () => {
    const named = osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'picomatch; CVE-2026-112366 still listed');
    expect(trivyDateProblems('# c\nCVE-2026-112366 exp:2027-01-16\n', named)).toEqual([]);
    expect(trivyDateProblems('CVE-2026-112366 exp:2027-02-16\n', named))
      .toEqual(['CVE-2026-112366 in .trivyignore expires 2027-02-16, but osv GHSA-aaaa-bbbb-cccc expires 2027-01-16']);
    expect(trivyDateProblems('CVE-2026-1 exp:2027-02-16\n', osv('CVE-2026-1', '2027-01-16T00:00:00Z', 'x')))
      .toEqual(['CVE-2026-1 in .trivyignore expires 2027-02-16, but osv CVE-2026-1 expires 2027-01-16']);
    expect(trivyDateProblems('CVE-2026-11 exp:2027-02-16\n', named), 'a prefix of a named id is not that id').toEqual([]);
    for (const reason of ['trivy (CVE-2026-112366)', 'trivy lists CVE-2026-112366; still', 'CVE-2026-112366,x', 'ids:CVE-2026-112366.']) {
      expect(trivyDateProblems('CVE-2026-112366 exp:2027-02-16\n', osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', reason)), reason)
        .toHaveLength(1);
    }
    expect(trivyDateProblems('CVE-2026-1\n', osv('CVE-2026-1', '2027-01-16T00:00:00Z', 'x')))
      .toEqual(['CVE-2026-1 in .trivyignore expires invalid, but osv CVE-2026-1 expires 2027-01-16']);
  });

  it('leaves a trivy-only entry unpaired', () => {
    expect(trivyDateProblems('AVD-DS-0002 exp:2027-02-16\n', osv('GHSA-aaaa-bbbb-cccc', '2027-01-16T00:00:00Z', 'x'))).toEqual([]);
  });
});
