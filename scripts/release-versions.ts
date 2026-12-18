/**
 * Checks the one native release counter (#753): `release-versions.json` lists every Android
 * `versionCode` (and iOS `buildNumber`) that left the build machine, and `app.json` must hold
 * the next unlisted code. Pure; `tests/release-versions.spec.ts` runs it on the real files.
 */
import { z } from 'zod';

/** Google Play's largest accepted versionCode. */
export const MAX_VERSION_CODE = 2_100_000_000;

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'R11';
export interface RuleError { rule: RuleId; message: string }

// Formats are checked by their own rules (R3, R4, R5, R10) so that each mistake names one rule.
const shared = {
  versionCode: z.number(),
  iosBuildNumber: z.string(),
  commit: z.string(),
  schemaVersion: z.number().int(),
};
const ReleaseEntry = z.object({ kind: z.literal('release'), tag: z.string().min(1), version: z.string(), ...shared }).strict();
const BurnedEntry = z.object({
  kind: z.literal('burned'), ...shared,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(1),
}).strict();
/** One ledger entry. Exported for the append-only check (#820), which parses every recorded version with it. */
export const LedgerEntrySchema = z.discriminatedUnion('kind', [ReleaseEntry, BurnedEntry]);
export const LedgerSchema = z.array(LedgerEntrySchema);
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

// Expo falls back to versionCode 1 when the field is missing (`getVersionCode`), so presence is a rule.
const AppSchema = z.object({
  expo: z.object({
    android: z.object({ versionCode: z.number() }),
    ios: z.object({ buildNumber: z.string() }),
  }),
});

const COMMIT = /^[0-9a-f]{40}$/;
const BUILD_NUMBER = /^[1-9][0-9]*$/;
const CORE_VERSION = /^\d+\.\d+\.\d+$/;
const PRERELEASE = /^[0-9A-Za-z.]+$/;

/** `x.y.z` or `x.y.z-pre`, written without a nested quantifier so it cannot backtrack. */
function isVersion(text: string): boolean {
  const dash = text.indexOf('-');
  if (dash < 0) return CORE_VERSION.test(text);
  return CORE_VERSION.test(text.slice(0, dash)) && PRERELEASE.test(text.slice(dash + 1));
}

/** A code and its iOS build number, from a ledger entry or from app.json. */
interface Counter { where: string; code: number; build: string }

const validCode = (code: number) => Number.isInteger(code) && code >= 1 && code <= MAX_VERSION_CODE;
const issues = (error: z.ZodError) => error.issues.map((issue) => issue.path.join('.') + ': ' + issue.message).join('; ');

/** R4 range, then R5 iOS parity. A code that fails R4 is not compared with its build number. */
function counterRules(counters: readonly Counter[]): RuleError[] {
  const errors: RuleError[] = [];
  for (const { where, code } of counters) {
    if (!validCode(code)) errors.push({ rule: 'R4', message: `${where}: versionCode ${String(code)} is not an integer in [1, ${String(MAX_VERSION_CODE)}]` });
  }
  for (const { where, code, build } of counters) {
    if (!BUILD_NUMBER.test(build)) errors.push({ rule: 'R5', message: `${where}: iOS build number "${build}" is not a decimal integer` });
    else if (validCode(code) && build !== String(code)) errors.push({ rule: 'R5', message: `${where}: iOS build number "${build}" differs from versionCode ${String(code)}` });
  }
  return errors;
}

/** R6 strictly increasing ledger codes and R7 a pending app.json code above them, over R4-valid codes only. */
function orderRules(entries: readonly Counter[], pending: Counter): RuleError[] {
  const errors: RuleError[] = [];
  let previous: Counter | undefined;
  for (const entry of entries.filter((each) => validCode(each.code))) {
    if (previous && entry.code <= previous.code) {
      errors.push({ rule: 'R6', message: `${entry.where}: versionCode ${String(entry.code)} is not above ${previous.where}'s ${String(previous.code)}` });
    }
    previous = entry;
  }
  const listed = entries.filter((each) => validCode(each.code)).map((each) => each.code);
  const highest = Math.max(0, ...listed);
  if (validCode(pending.code) && pending.code <= highest) {
    errors.push({ rule: 'R7', message: `app.json versionCode ${String(pending.code)} is not above the highest listed code ${String(highest)}: it is burned` });
  }
  return errors;
}

/** R8 unique tags, R9 non-decreasing schema, R10 version text, R11 current schema at least the last listed. */
function historyRules(ledger: readonly LedgerEntry[], schemaVersion: number): RuleError[] {
  const errors: RuleError[] = [];
  const tags = new Set<string>();
  ledger.forEach((entry, index) => {
    const previous = ledger[index - 1];
    if (previous && entry.schemaVersion < previous.schemaVersion) {
      errors.push({ rule: 'R9', message: `entry ${String(index)}: schemaVersion ${String(entry.schemaVersion)} is below the previous ${String(previous.schemaVersion)}` });
    }
    if (entry.kind !== 'release') return;
    if (tags.has(entry.tag)) errors.push({ rule: 'R8', message: `entry ${String(index)}: tag ${entry.tag} is listed twice` });
    tags.add(entry.tag);
    if (!isVersion(entry.version)) errors.push({ rule: 'R10', message: `entry ${String(index)}: version "${entry.version}" is not x.y.z[-pre]` });
  });
  const last = ledger.at(-1);
  if (last && schemaVersion < last.schemaVersion) {
    errors.push({ rule: 'R11', message: `SCHEMA_VERSION ${String(schemaVersion)} is below the last listed schemaVersion ${String(last.schemaVersion)}: roll forward, never lower it` });
  }
  return errors.sort((a, b) => Number(a.rule.slice(1)) - Number(b.rule.slice(1)));
}

/**
 * Every rule broken by `app` (parsed app.json), `ledger` (parsed release-versions.json) and the
 * current `SCHEMA_VERSION`, in rule order. Empty when the release counter is consistent.
 */
export function checkReleaseVersions(app: unknown, ledger: unknown, schemaVersion: number): RuleError[] {
  const parsedLedger = LedgerSchema.safeParse(ledger);
  const parsedApp = AppSchema.safeParse(app);
  const shape: RuleError[] = [];
  if (!parsedLedger.success) shape.push({ rule: 'R1', message: 'release-versions.json: ' + issues(parsedLedger.error) });
  if (!parsedApp.success) shape.push({ rule: 'R2', message: 'app.json: ' + issues(parsedApp.error) });
  if (!parsedLedger.success || !parsedApp.success) return shape;
  const entries = parsedLedger.data;
  const counters = entries.map((entry, index): Counter => ({ where: `entry ${String(index)}`, code: entry.versionCode, build: entry.iosBuildNumber }));
  const pending: Counter = { where: 'app.json', code: parsedApp.data.expo.android.versionCode, build: parsedApp.data.expo.ios.buildNumber };
  const commits = entries.flatMap((entry, index): RuleError[] => (COMMIT.test(entry.commit) ? []
    : [{ rule: 'R3', message: `entry ${String(index)}: commit "${entry.commit}" is not 40 lowercase hex characters` }]));
  return [...commits, ...counterRules([...counters, pending]), ...orderRules(counters, pending), ...historyRules(entries, schemaVersion)];
}
