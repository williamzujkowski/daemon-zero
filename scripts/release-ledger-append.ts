/**
 * The append-only rule for release-versions.json (#820, spec revision 2 as amended by revisions 3 and 4): every entry
 * any recorded version held stays in the head ledger, identical and in order, new entries only at the end, and
 * mistakes are corrected only by appended `replace` records. Pure; scripts/release-ledger-repo.ts reads the versions.
 */
import { z } from 'zod';
import { LedgerEntrySchema, type LedgerEntry } from './release-versions';

export type LedgerRuleId = 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7';
export interface LedgerFinding { rule: LedgerRuleId; message: string }
/** File texts; `null` where the file is absent. */
export interface LedgerFiles { ledger: string | null; corrections: string | null }
export interface RecordedVersion extends LedgerFiles { commit: string }
export interface AppendInput {
  head: LedgerFiles;
  /** P's version first, then each earlier recorded version, the anchor last. */
  versions: readonly RecordedVersion[];
  /** PR mode only: the PR's own number, which a new record may not cite as its issue. */
  prNumber?: number;
  /** Paths changed from P to H; when given, A7 applies. */
  changedPaths?: readonly string[];
  /** Tests only: today's entry schema grown by an optional field (spec revision 4 §1). */
  entrySchema?: z.ZodType<LedgerEntry, unknown>;
}
export interface AppendResult { rules: LedgerRuleId[]; findings: LedgerFinding[]; lines: string[] }

export const LEDGER_FILE = 'release-versions.json';
export const CORRECTIONS_FILE = 'release-versions-corrections.json';
/** What a PR adding a correction record may change (A7). */
export const CORRECTION_SCOPE: readonly string[] = [LEDGER_FILE, CORRECTIONS_FILE, 'app.json'];

type Json = Record<string, unknown>;
type EntrySchema = z.ZodType<LedgerEntry, unknown>;

/**
 * Identity is deep equality of JSON.parse values: object key order ignored, array order kept. Two values are identical
 * exactly when their canonical texts are equal.
 */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const object = value as Json;
    return '{' + Object.keys(object).sort().map((key) => JSON.stringify(key) + ':' + canonical(object[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

// The file is an array of objects; each record's own shape is a stateless rule, so an old record with a bad shape is
// void rather than making the whole file unreadable.
const CorrectionsFileSchema = z.array(z.looseObject({}));
const issues = (error: z.ZodError) => error.issues.map((issue) => issue.path.join('.') + ': ' + issue.message).join('; ');

type Parsed<T> = { ok: true; value: T } | { ok: false; cause: string };

function parseJson(text: string | null, file: string): Parsed<unknown> {
  if (text === null) return { ok: false, cause: `${file} is absent` };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, cause: `${file} is not JSON` };
  }
}

/** The raw JSON.parse entries (never the Zod output), once the strict schema accepts them. */
function parseLedger(text: string | null, entry: EntrySchema): Parsed<Json[]> {
  const json = parseJson(text, LEDGER_FILE);
  if (!json.ok) return json;
  const parsed = z.array(entry).safeParse(json.value);
  return parsed.success ? { ok: true, value: json.value as Json[] } : { ok: false, cause: `${LEDGER_FILE}: ${issues(parsed.error)}` };
}

function parseCorrections(text: string | null): Parsed<Json[]> {
  const json = parseJson(text, CORRECTIONS_FILE);
  if (!json.ok) return json;
  const parsed = CorrectionsFileSchema.safeParse(json.value);
  return parsed.success ? { ok: true, value: json.value as Json[] } : { ok: false, cause: `${CORRECTIONS_FILE}: ${issues(parsed.error)}` };
}

const recordSchema = (entry: EntrySchema) => z.object({
  op: z.literal('replace'), from: entry, to: entry,
  issue: z.number().int().positive(),
  decision: z.string().regex(/^\d+$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(1),
}).strict();

/** The stateless rules of §3; the first one a record breaks, or undefined. */
function statelessProblem(record: Json, entry: EntrySchema): string | undefined {
  const parsed = recordSchema(entry).safeParse(record);
  if (!parsed.success) return issues(parsed.error);
  const { from, to } = parsed.data;
  if (canonical(record.from) === canonical(record.to)) return 'from is identical to to';
  if (to.kind !== from.kind) return `changes kind ${from.kind} to ${to.kind}`;
  if (to.versionCode < from.versionCode) return `lowers versionCode ${String(from.versionCode)} to ${String(to.versionCode)}`;
  if (to.schemaVersion < from.schemaVersion) return `lowers schemaVersion ${String(from.schemaVersion)} to ${String(to.schemaVersion)}`;
  return undefined;
}

interface Version { commit: string; ledger: Json[]; corrections: Set<string>; records: Json[] }
interface Correction { record: Json; key: string; old: boolean; void: boolean; problem: string | undefined; applicable: boolean }

/** Parses each recorded version; a non-anchor version that does not parse is skipped as a whole, the anchor is A1. */
function readVersions(input: readonly RecordedVersion[], entry: EntrySchema, lines: string[]): Version[] | LedgerFinding {
  const versions: Version[] = [];
  for (const [index, recorded] of input.entries()) {
    const ledger = parseLedger(recorded.ledger, entry);
    const corrections = recorded.corrections === null ? { ok: true as const, value: [] } : parseCorrections(recorded.corrections);
    const anchor = index === input.length - 1;
    if (!ledger.ok || !corrections.ok) {
      const cause = !ledger.ok ? ledger.cause : (corrections as { cause: string }).cause;
      if (anchor) return { rule: 'A1', message: `anchor ${recorded.commit}: ${cause}` };
      lines.push(`version ${recorded.commit}: skipped: ${cause}`);
      continue;
    }
    lines.push(`version ${recorded.commit}: checked`);
    versions.push({ commit: recorded.commit, ledger: ledger.value, corrections: new Set(corrections.value.map(canonical)), records: corrections.value });
  }
  return versions;
}

/** Old = identical to a record of any parseable recorded corrections file; old records failing a rule are void. */
function classify(records: readonly Json[], versions: readonly Version[], entry: EntrySchema, lines: string[]): Correction[] {
  const known = new Set(versions.flatMap((version) => [...version.corrections]));
  return records.map((record, index) => {
    const key = canonical(record);
    const old = known.has(key);
    const problem = statelessProblem(record, entry);
    const isVoid = old && problem !== undefined;
    if (isVoid) lines.push(`void: record ${String(index)}: ${problem}`);
    const applicable = !isVoid && entry.safeParse(record.from).success && entry.safeParse(record.to).success;
    return { record, key, old, void: isVoid, problem, applicable };
  });
}

/** One version's ledger with every applicable head record it does not already hold applied, in head order. */
function required(version: Version, corrections: readonly Correction[]): Json[] {
  const ledger = [...version.ledger];
  for (const correction of corrections) {
    if (!correction.applicable || version.corrections.has(correction.key)) continue;
    const at = ledger.findIndex((each) => canonical(each) === canonical(correction.record.from));
    if (at >= 0) ledger[at] = correction.record.to as Json;
  }
  return ledger;
}

/** True when `wanted` appears in `held` in the same relative order (by canonical text). */
function inOrder(wanted: readonly string[], held: readonly string[]): boolean {
  let at = 0;
  for (const key of wanted) {
    while (at < held.length && held[at] !== key) at += 1;
    if (at === held.length) return false;
    at += 1;
  }
  return true;
}

const describe = (entry: Json) => `versionCode ${String(entry.versionCode)} (${String(entry.kind)})`;

/** A2 (every required entry present), else A3 (same relative order, new entries only after the last known one). */
function entryFindings(versions: readonly Version[], head: readonly Json[], corrections: readonly Correction[]): LedgerFinding[] {
  const held = head.map(canonical);
  const requiredBy = versions.map((version) => ({ version, ledger: required(version, corrections).map(canonical), raw: required(version, corrections) }));
  const lost: LedgerFinding[] = [];
  for (const { version, ledger, raw } of requiredBy) {
    ledger.forEach((key, index) => {
      if (!held.includes(key)) lost.push({ rule: 'A2', message: `${version.commit}: entry ${String(index)}, ${describe(raw[index] as Json)}, is missing or changed` });
    });
  }
  if (lost.length > 0) return lost;
  const order: LedgerFinding[] = requiredBy.filter(({ ledger }) => !inOrder(ledger, held))
    .map(({ version }) => ({ rule: 'A3', message: `${version.commit}: its entries are not in their recorded order` }));
  const known = new Set(requiredBy.flatMap(({ ledger }) => ledger));
  const lastKnown = held.reduce((last, key, index) => (known.has(key) ? index : last), -1);
  held.forEach((key, index) => {
    if (!known.has(key) && index < lastKnown) order.push({ rule: 'A3', message: `entry ${String(index)}, ${describe(head[index] as Json)}, is new but not at the end` });
  });
  return order;
}

/** A4: every recorded corrections file's records kept in order, and new records only after the old ones. */
function keptFindings(versions: readonly Version[], corrections: readonly Correction[]): LedgerFinding[] {
  const held = corrections.map((each) => each.key);
  const findings: LedgerFinding[] = versions.filter((version) => !inOrder(version.records.map(canonical), held))
    .map((version) => ({ rule: 'A4', message: `${version.commit}: a correction record it holds is missing, changed or moved` }));
  const lastOld = corrections.reduce((last, each, index) => (each.old ? index : last), -1);
  corrections.forEach((each, index) => {
    if (!each.old && index < lastOld) findings.push({ rule: 'A4', message: `record ${String(index)} is new but placed before an old record` });
  });
  return findings;
}

/** A5 on new records: stateless rules, the effect rule against P's ledger, the self-issue guard, decision reuse. */
function validFindings(base: Version | undefined, corrections: readonly Correction[], prNumber: number | undefined): LedgerFinding[] {
  const findings: LedgerFinding[] = [];
  const ledger = [...(base?.ledger ?? [])];
  corrections.forEach((each, index) => {
    const where = `record ${String(index)}`;
    if (!each.old && each.problem !== undefined) findings.push({ rule: 'A5', message: `${where}: ${each.problem}` });
    if (!each.old && prNumber !== undefined && each.record.issue === prNumber) findings.push({ rule: 'A5', message: `${where}: issue is the PR itself (#${String(prNumber)})` });
    const reused = corrections.some((other) => other.key !== each.key && other.record.decision === each.record.decision);
    if (!each.old && reused) findings.push({ rule: 'A5', message: `${where}: decision ${String(each.record.decision)} is cited by another record` });
    if (!each.applicable || base?.corrections.has(each.key)) return;
    const at = ledger.findIndex((entry) => canonical(entry) === canonical(each.record.from));
    if (at >= 0) ledger[at] = each.record.to as Json;
    else if (!each.old) findings.push({ rule: 'A5', message: `${where}: its from is not in P's ledger at its turn` });
  });
  return findings;
}

/** A7: a PR that adds a new record changes only the two ledger files and app.json. */
function scopeFindings(corrections: readonly Correction[], changed: readonly string[] | undefined): LedgerFinding[] {
  if (changed === undefined || !corrections.some((each) => !each.old)) return [];
  return changed.filter((path) => !CORRECTION_SCOPE.includes(path))
    .map((path) => ({ rule: 'A7', message: `a new correction record comes with a change to ${path}` }));
}

function result(findings: readonly LedgerFinding[], lines: readonly string[]): AppendResult {
  const rules = [...new Set(findings.map((each) => each.rule))].sort();
  return { rules, findings: [...findings], lines: [...lines, ...findings.map((each) => `${each.rule}: ${each.message}`)] };
}

/** Every A-rule (A1-A5, A7) the head breaks against the recorded versions. A6 is the repository reader's. */
export function checkLedgerAppend(input: AppendInput): AppendResult {
  const entry = input.entrySchema ?? LedgerEntrySchema;
  const lines: string[] = [];
  const ledger = parseLedger(input.head.ledger, entry);
  const corrections = parseCorrections(input.head.corrections);
  if (!ledger.ok) return result([{ rule: 'A1', message: `head: ${ledger.cause}` }], lines);
  if (!corrections.ok) return result([{ rule: 'A1', message: `head: ${corrections.cause}` }], lines);
  if (input.versions.length === 0) return result([{ rule: 'A1', message: 'no recorded versions (the anchor is required)' }], lines);
  const versions = readVersions(input.versions, entry, lines);
  if (!Array.isArray(versions)) return result([versions], lines);
  const classified = classify(corrections.value, versions, entry, lines);
  return result([
    ...entryFindings(versions, ledger.value, classified),
    ...keptFindings(versions, classified),
    ...validFindings(versions[0], classified, input.prNumber),
    ...scopeFindings(classified, input.changedPaths),
  ], lines);
}
