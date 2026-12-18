/**
 * Ledger fixtures shared by the append-only specs (#820): the base ledger B of spec revision 2 §5 (the two seeds, burned
 * 3 at schema 45 and burned 5 at schema 46), entries to append, and `replace` correction records.
 */
type Entry = Record<string, unknown>;

const clone = <T>(value: T): T => structuredClone(value);
const hex = (char: string) => char.repeat(40);

export const SEED_1: Entry = { kind: 'release', tag: 'v0.1.0-rc.1', version: '0.1.0', versionCode: 1, iosBuildNumber: '1', commit: '866d280022c4c525d7380e5e742a903b79174e08', schemaVersion: 3 };
export const SEED_2: Entry = { kind: 'release', tag: 'v0.2.0-rc.1', version: '0.2.0-rc.1', versionCode: 2, iosBuildNumber: '2', commit: '758d0367d12c7456883f549e4aef419e194c6df8', schemaVersion: 4 };

export const burned = (code: number, schemaVersion: number, extra: Entry = {}): Entry => ({
  kind: 'burned', versionCode: code, iosBuildNumber: String(code), commit: hex('a'), schemaVersion,
  date: '2026-12-17', reason: `tester APK ${String(code)}`, ...extra,
});

export const release = (code: number, schemaVersion: number): Entry => ({
  kind: 'release', tag: `v0.${String(code)}.0`, version: `0.${String(code)}.0`, versionCode: code,
  iosBuildNumber: String(code), commit: hex('c'), schemaVersion,
});

/** B: seeds, burned 3 (schema 45), burned 5 (schema 46). */
export const baseLedger = (): Entry[] => clone([SEED_1, SEED_2, burned(3, 45), burned(5, 46)]);

/** B without the entry with this code. */
export const without = (code: number): Entry[] => baseLedger().filter((entry) => entry.versionCode !== code);

/** B with the entry at `index` replaced. */
export const withEntry = (index: number, entry: Entry): Entry[] => baseLedger().map((each, at) => (at === index ? clone(entry) : each));

/** SEED_1 with its commit mistyped to `b…`: the subject of the valid correction. */
export const seed1Fixed = (): Entry => ({ ...clone(SEED_1), commit: hex('b') });

let decisions = 7_000_000;

/** A valid-shaped `replace` record; a fresh `decision` each call unless given. */
export const replace = (from: Entry, to: Entry, extra: Entry = {}): Entry => {
  decisions += 1;
  return { op: 'replace', from: clone(from), to: clone(to), issue: 900, decision: String(decisions), date: '2026-12-18', reason: 'mistyped field', ...extra };
};

export const text = (value: unknown): string => JSON.stringify(value, null, 2) + '\n';

/** The key order of every object reversed, at every depth: same parsed value, different text. */
export const reversedKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(reversedKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).reverse().map(([key, each]) => [key, reversedKeys(each)]));
  }
  return value;
};
