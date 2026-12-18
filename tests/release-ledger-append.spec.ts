/**
 * T1 of #820 (spec revision 2 §5, with revision 3 and 4 rows): the pure append-only rule over in-memory recorded
 * versions. Each case asserts the exact list of A-rule ids; versions are listed newest (P) first, the anchor last.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkLedgerAppend, type RecordedVersion } from '../scripts/release-ledger-append';
import { LedgerEntrySchema, checkReleaseVersions } from '../scripts/release-versions';
import {
  SEED_2, baseLedger, burned, release, replace, reversedKeys, seed1Fixed, text, withEntry, without,
} from './release-ledger-fixtures';

type Entry = Record<string, unknown>;
const ANCHOR = 'a'.repeat(40);
const version = (commit: string, ledger: unknown, corrections?: unknown): RecordedVersion => ({
  commit, ledger: text(ledger), corrections: corrections === undefined ? null : text(corrections),
});
const anchorB = version(ANCHOR, baseLedger());
const head = (ledger: unknown, corrections: unknown = []) => ({ ledger: text(ledger), corrections: text(corrections) });
const check = (ledger: unknown, corrections: unknown = [], versions: RecordedVersion[] = [anchorB], extra = {}) =>
  checkLedgerAppend({ head: head(ledger, corrections), versions, ...extra });
const rules = (...args: Parameters<typeof check>) => check(...args).rules;
const app = (code: number) => ({ expo: { android: { versionCode: code }, ios: { buildNumber: String(code) } } });

describe('identity: parsed values, key order ignored', () => {
  it('passes H = B, a whitespace reformat and a key reorder inside an entry', () => {
    expect(rules(baseLedger())).toEqual([]);
    expect(checkLedgerAppend({ head: { ledger: JSON.stringify(baseLedger()), corrections: '[]' }, versions: [anchorB] }).rules).toEqual([]);
    expect(rules(reversedKeys(baseLedger()))).toEqual([]);
  });

  it('A2: a key reorder plus a changed value', () => {
    expect(rules(reversedKeys(withEntry(2, burned(3, 45, { reason: 'other' }))))).toEqual(['A2']);
  });
});

describe('appends', () => {
  it('passes a pure append, a burned append and two appends', () => {
    expect(rules([...baseLedger(), release(6, 46)])).toEqual([]);
    expect(rules([...baseLedger(), burned(6, 46)])).toEqual([]);
    expect(rules([...baseLedger(), burned(6, 46), release(7, 47)])).toEqual([]);
  });

  it('A3: a new entry inserted mid-ledger, and two entries swapped', () => {
    const ledger = baseLedger();
    expect(rules([...ledger.slice(0, 3), burned(4, 45), ...ledger.slice(3)])).toEqual(['A3']);
    expect(rules([ledger[0], ledger[2], ledger[1], ledger[3]])).toEqual(['A3']);
  });
});

describe('the #817 N1 rollbacks pass R1-R11 and fail here', () => {
  it('N1a: the newest entry removed and app.json lowered to its code', () => {
    expect(checkReleaseVersions(app(5), without(5), 46)).toEqual([]);
    expect(rules(without(5))).toEqual(['A2']);
  });

  it('N1b: the newest code (and build number) lowered with app.json', () => {
    const lowered = withEntry(3, burned(4, 46));
    expect(checkReleaseVersions(app(5), lowered, 46)).toEqual([]);
    expect(rules(lowered)).toEqual(['A2']);
  });

  it('N1c: the newest entry removed and app.json and SCHEMA_VERSION lowered together', () => {
    expect(checkReleaseVersions(app(4), without(5), 45)).toEqual([]);
    expect(rules(without(5))).toEqual(['A2']);
  });

  // #819 release review 7848956699 N2: two more edits that R1-R11 pass.
  it('the newest entry\'s schemaVersion lowered together with SCHEMA_VERSION', () => {
    const lowered = withEntry(3, burned(5, 45));
    expect(checkReleaseVersions(app(6), lowered, 45)).toEqual([]);
    expect(rules(lowered)).toEqual(['A2']);
  });

  it('A2: a middle entry removed (R1-R11 pass it), or one removed and one appended', () => {
    expect(checkReleaseVersions(app(6), without(3), 46)).toEqual([]);
    expect(rules(without(3))).toEqual(['A2']);
    expect(rules([...without(3), burned(6, 46)])).toEqual(['A2']);
  });
});

describe('every recorded version binds (sticky)', () => {
  const bypass = version('b'.repeat(40), without(5));

  // #821 release review 7850748991 B1: a reorder on main records both orders, so no forward PR is green again.
  it('A3: once a reorder is recorded, restoring the original order stays red, and so does keeping it', () => {
    const ledger = baseLedger();
    const swapped = [ledger[0], ledger[1], ledger[3], ledger[2]];
    const reordered = [version('b'.repeat(40), swapped), anchorB];
    expect(rules(baseLedger(), [], reordered)).toEqual(['A3']);
    expect(rules(swapped, [], reordered)).toEqual(['A3']);
  });
  it('A2 while the bypass stands; [] once the entry is back', () => {
    expect(rules(without(5), [], [bypass, anchorB])).toEqual(['A2']);
    expect(rules(baseLedger(), [], [bypass, anchorB])).toEqual([]);
  });

  it('a lost middle entry re-inserted at its place passes; leaving it out with a new 6 is A2', () => {
    const middle = version('b'.repeat(40), without(3));
    expect(rules(baseLedger(), [], [middle, anchorB])).toEqual([]);
    expect(rules([...without(3), burned(6, 46)], [], [middle, anchorB])).toEqual(['A2']);
  });

  it('skips an unparseable version, names it, and the earlier versions still bind', () => {
    const broken: RecordedVersion = { commit: 'c'.repeat(40), ledger: '{"not": "a ledger"', corrections: null };
    const result = check(without(5), [], [broken, anchorB]);
    expect(result.rules).toEqual(['A2']);
    expect(result.lines).toContain(`version ${'c'.repeat(40)}: skipped: release-versions.json is not JSON`);
    expect(rules(baseLedger(), [], [broken, anchorB])).toEqual([]);
  });

  it('A1: the anchor version unparseable', () => {
    expect(rules(baseLedger(), [], [{ commit: ANCHOR, ledger: '[{"kind": "x"}]', corrections: null }])).toEqual(['A1']);
    expect(rules(baseLedger(), [], [{ commit: ANCHOR, ledger: null, corrections: null }])).toEqual(['A1']);
  });

  it('A1: H ledger missing or failing its schema; H corrections missing or failing theirs', () => {
    expect(checkLedgerAppend({ head: { ledger: null, corrections: '[]' }, versions: [anchorB] }).rules).toEqual(['A1']);
    expect(rules([...baseLedger(), { kind: 'burned' }])).toEqual(['A1']);
    expect(checkLedgerAppend({ head: { ledger: text(baseLedger()), corrections: null }, versions: [anchorB] }).rules).toEqual(['A1']);
    expect(rules(baseLedger(), {})).toEqual(['A1']);
    expect(rules(baseLedger(), [1])).toEqual(['A1']);
  });

  it('a version without a corrections file counts as []', () => {
    expect(anchorB.corrections).toBeNull();
    expect(rules(baseLedger(), [], [version('d'.repeat(40), baseLedger(), []), anchorB])).toEqual([]);
  });

  it('the anchor version lacking an optional field that later entries carry still parses (format only grows)', () => {
    const grown = z.preprocess((value) => {
      if (value === null || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'note'));
    }, LedgerEntrySchema);
    const later = version('e'.repeat(40), [...baseLedger(), burned(6, 46, { note: 'optional' })]);
    const result = checkLedgerAppend({ head: head([...baseLedger(), burned(6, 46, { note: 'optional' })]), versions: [later, anchorB], entrySchema: grown });
    expect(result.rules).toEqual([]);
    expect(result.lines).not.toContain(expect.stringContaining('skipped'));
  });
});

describe('corrections (E3)', () => {
  const fix = () => replace(baseLedger()[0] as Entry, seed1Fixed());
  const fixed = () => withEntry(0, seed1Fixed());

  it('passes a valid replace of a seed commit; the same edit without a record is A2', () => {
    expect(rules(fixed(), [fix()])).toEqual([]);
    expect(rules(fixed(), [])).toEqual(['A2']);
  });

  it('A5: a replace lowering versionCode, lowering schemaVersion, or changing kind', () => {
    expect(rules(withEntry(3, burned(4, 46)), [replace(burned(5, 46), burned(4, 46))])).toEqual(['A5']);
    expect(rules(withEntry(3, burned(5, 45)), [replace(burned(5, 46), burned(5, 45))])).toEqual(['A5']);
    expect(rules(withEntry(3, release(5, 46)), [replace(burned(5, 46), release(5, 46))])).toEqual(['A5']);
  });

  it('passes a replace raising a code (3 to 4)', () => {
    expect(rules(withEntry(2, burned(4, 45)), [replace(burned(3, 45), burned(4, 45))])).toEqual([]);
  });

  it('A5: from identical to to, and a new record whose from is absent from P', () => {
    expect(rules(baseLedger(), [replace(burned(5, 46), burned(5, 46))])).toEqual(['A5']);
    expect(rules(baseLedger(), [replace(burned(9, 46), burned(9, 47))])).toEqual(['A5']);
  });

  it('A5: a reused decision, the PR itself as issue, an extra key, a non-digit decision', () => {
    const second = replace(SEED_2, { ...SEED_2, commit: 'd'.repeat(40) });
    const both = withEntry(0, seed1Fixed()).map((entry, at) => (at === 1 ? second.to : entry));
    expect(rules(both, [fix(), second])).toEqual([]);
    const first = fix();
    expect(rules(both, [first, { ...second, decision: first.decision }])).toEqual(['A5']);
    expect(rules(fixed(), [fix()], [anchorB], { prNumber: 900 })).toEqual(['A5']);
    expect(rules(fixed(), [fix()], [anchorB], { prNumber: 901 })).toEqual([]);
    expect(rules(fixed(), [{ ...fix(), note: 'x' }])).toEqual(['A5']);
    expect(rules(fixed(), [{ ...fix(), decision: '12a' }])).toEqual(['A5']);
  });

  it('chain a→b then b→c, from a version holding a: H holding c passes, H holding b is A2', () => {
    const b = seed1Fixed();
    const c = { ...b, commit: 'e'.repeat(40) };
    const chain = [replace(baseLedger()[0] as Entry, b), replace(b, c)];
    expect(rules(withEntry(0, c), chain)).toEqual([]);
    expect(rules(withEntry(0, b), chain)).toEqual(['A2']);
  });

  describe('old records (A4) and void records', () => {
    // R added a record without changing its ledger (6 still mistyped), as a version on main may hold.
    const typo = burned(6, 46, { reason: 'tpyo' });
    const r = replace(typo, burned(6, 46));
    const history = [version('f'.repeat(40), [...baseLedger(), typo], [r]), anchorB];

    it('A4: an older record removed, or edited', () => {
      expect(rules([...baseLedger(), typo], [], history)).toEqual(['A4']);
      expect(rules([...baseLedger(), burned(6, 46)], [{ ...r, reason: 'edited' }], history)).toEqual(['A4']);
    });

    it('A4: an older record moved after a new one', () => {
      const r1 = fix();
      const p = version('f'.repeat(40), fixed(), [r1]);
      const r2 = replace(SEED_2, { ...SEED_2, commit: 'd'.repeat(40) });
      const ledger = fixed().map((entry, at) => (at === 1 ? r2.to : entry));
      expect(rules(ledger, [r1, r2], [p, anchorB])).toEqual([]);
      expect(rules(ledger, [r2, r1], [p, anchorB])).toEqual(['A4']);
    });

    // #821 release review N3: A4 keeps the old records' relative order, not only their presence.
    it('A4: two old records swapped', () => {
      const r1 = fix();
      const r2 = replace(SEED_2, { ...SEED_2, commit: 'd'.repeat(40) });
      const ledger = fixed().map((entry, at) => (at === 1 ? r2.to : entry));
      const p = version('f'.repeat(40), ledger, [r1, r2]);
      expect(rules(ledger, [r1, r2], [p, anchorB])).toEqual([]);
      expect(rules(ledger, [r2, r1], [p, anchorB])).toEqual(['A4']);
      // #821 release review 7850748991 B1: once a bypass X has recorded the swap, swapping the records back stays A4,
      // and so does keeping it: both orders are recorded.
      const x = version('e'.repeat(40), ledger, [r2, r1]);
      expect(rules(ledger, [r1, r2], [x, p, anchorB])).toEqual(['A4']);
      expect(rules(ledger, [r2, r1], [x, p, anchorB])).toEqual(['A4']);
    });

    // A bypass put a record lowering code 5 on main, without changing the ledger.
    const v = replace(burned(5, 46), burned(4, 46));
    const voidHistory = [version('f'.repeat(40), baseLedger(), [v]), anchorB];

    it('an old record failing a stateless rule is void: printed, never applied, still kept', () => {
      const result = check(baseLedger(), [v], voidHistory);
      expect(result.rules).toEqual([]);
      expect(result.lines).toContainEqual(expect.stringMatching(/^void: record 0: /));
      expect(rules(withEntry(3, burned(4, 46)), [v], voidHistory)).toEqual(['A2']);
      expect(rules(baseLedger(), [], voidHistory)).toEqual(['A4']);
    });

    it('A5: a new record reusing a void record\'s decision', () => {
      expect(rules(fixed(), [v, { ...fix(), decision: v.decision }], voidHistory)).toEqual(['A5']);
    });
  });

  describe('old and new are measured against every recorded corrections file (revision 4)', () => {
    const r = replace(baseLedger()[0] as Entry, seed1Fixed());
    const recorded = version('1'.repeat(40), withEntry(0, seed1Fixed()), [r]);
    const deleted = version('2'.repeat(40), withEntry(0, seed1Fixed()), []);
    const history = [deleted, recorded, anchorB];

    it('a record deleted by a bypass and put back is old: []; left out it is [A2, A4]', () => {
      expect(rules(withEntry(0, seed1Fixed()), [r], history)).toEqual([]);
      expect(rules(withEntry(0, seed1Fixed()), [], history)).toEqual(['A2', 'A4']);
    });

    it('a corrupted corrections file is skipped and restoring it passes', () => {
      const corrupt: RecordedVersion = { commit: '3'.repeat(40), ledger: text(withEntry(0, seed1Fixed())), corrections: '[{' };
      const result = check(withEntry(0, seed1Fixed()), [r], [corrupt, recorded, anchorB]);
      expect(result.rules).toEqual([]);
      expect(result.lines).toContain(`version ${'3'.repeat(40)}: skipped: release-versions-corrections.json is not JSON`);
    });

    it('A5: restoring r and adding a new record that reuses its decision', () => {
      const second = replace(SEED_2, { ...SEED_2, commit: 'd'.repeat(40) }, { decision: r.decision });
      const ledger = withEntry(0, seed1Fixed()).map((entry, at) => (at === 1 ? second.to : entry));
      expect(rules(ledger, [r, second], history)).toEqual(['A5']);
    });

    it('a restored old record is not counted for A7', () => {
      expect(rules(withEntry(0, seed1Fixed()), [r], history, { changedPaths: ['src/x.ts', 'release-versions-corrections.json'] })).toEqual([]);
    });
  });

  it('A7: a new record plus src/x.ts; with app.json only it passes', () => {
    const paths = ['release-versions.json', 'release-versions-corrections.json'];
    expect(rules(fixed(), [fix()], [anchorB], { changedPaths: [...paths, 'src/x.ts'] })).toEqual(['A7']);
    expect(rules(fixed(), [fix()], [anchorB], { changedPaths: [...paths, 'app.json'] })).toEqual([]);
    expect(rules([...baseLedger(), burned(6, 46)], [], [anchorB], { changedPaths: [...paths, 'src/x.ts'] })).toEqual([]);
  });
});
