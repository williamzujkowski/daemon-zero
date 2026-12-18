/**
 * The native release counter (#753): the ledger of codes that left the build machine and the
 * pending code in app.json. The real files must pass; each fixture breaks one rule and must
 * yield exactly that rule's error.
 */
import { describe, expect, it } from 'vitest';
import app from '../app.json';
import ledger from '../release-versions.json';
import { MAX_VERSION_CODE, checkReleaseVersions } from '../scripts/release-versions';
import { SCHEMA_VERSION } from '../src/engine/state';

const SEEDS = [
  { kind: 'release', tag: 'v0.1.0-rc.1', version: '0.1.0', versionCode: 1, iosBuildNumber: '1', commit: '866d280022c4c525d7380e5e742a903b79174e08', schemaVersion: 3 },
  { kind: 'release', tag: 'v0.2.0-rc.1', version: '0.2.0-rc.1', versionCode: 2, iosBuildNumber: '2', commit: '758d0367d12c7456883f549e4aef419e194c6df8', schemaVersion: 4 },
];
const BURNED = { kind: 'burned', versionCode: 3, iosBuildNumber: '3', commit: 'a'.repeat(40), schemaVersion: 45, date: '2026-12-17', reason: 'tester APK for #6' };

type Entry = Record<string, unknown>;
const clone = <T>(value: T): T => structuredClone(value);
const baseLedger = (): Entry[] => clone(SEEDS);
const baseApp = (code: unknown = 3, build: unknown = '3') => ({ expo: { name: 'x', android: { versionCode: code }, ios: { buildNumber: build } } });
const rules = (appJson: unknown, entries: unknown, schema = 45) => checkReleaseVersions(appJson, entries, schema).map((error) => error.rule);
const withEntry = (index: number, change: Entry) => baseLedger().map((entry, at) => (at === index ? { ...entry, ...change } : entry));

describe('the real release files', () => {
  it('hold a pending code above every listed code, with the current SCHEMA_VERSION', () => {
    expect(checkReleaseVersions(app, ledger, SCHEMA_VERSION)).toEqual([]);
  });

  it('never drop or rewrite the published releases (their codes are burned)', () => {
    expect(ledger.slice(0, SEEDS.length)).toEqual(SEEDS);
  });
});

describe('checkReleaseVersions', () => {
  it('passes the valid base, a burned entry and the Play maximum in app.json', () => {
    expect(rules(baseApp(), baseLedger())).toEqual([]);
    expect(rules(baseApp(4, '4'), [...baseLedger(), clone(BURNED)])).toEqual([]);
    expect(rules(baseApp(MAX_VERSION_CODE, String(MAX_VERSION_CODE)), baseLedger())).toEqual([]);
  });

  it('R1: a misspelt key, a burned entry with a tag, or a burned entry without a reason', () => {
    expect(rules(baseApp(), [...baseLedger().slice(0, 1), { ...baseLedger()[1], versioncode: 2 }])).toEqual(['R1']);
    expect(rules(baseApp(4, '4'), [...baseLedger(), { ...clone(BURNED), tag: 'v0.3.0' }])).toEqual(['R1']);
    expect(rules(baseApp(4, '4'), [...baseLedger(), { ...clone(BURNED), reason: ' ' }])).toEqual(['R1']);
  });

  it('R2: app.json without a versionCode (Expo would build code 1) or with a numeric buildNumber', () => {
    const missing = baseApp();
    delete (missing.expo.android as Entry).versionCode;
    expect(rules(missing, baseLedger())).toEqual(['R2']);
    expect(rules(baseApp(3, 3), baseLedger())).toEqual(['R2']);
  });

  it('R3: a short commit, or a full one in uppercase hex (#803 N3)', () => {
    expect(rules(baseApp(), withEntry(0, { commit: '866d280' }))).toEqual(['R3']);
    expect(rules(baseApp(), withEntry(0, { commit: '866D280022C4C525D7380E5E742A903B79174E08' }))).toEqual(['R3']);
  });

  // #818 (testing N2): 41 characters whose first or last 40 are a valid commit, so each anchor is pinned on its own.
  const valid = '866d280022c4c525d7380e5e742a903b79174e08';
  it.each([
    ['a character before the 40 hex (the ^ anchor)', `x${valid}`],
    ['a character after the 40 hex (the $ anchor)', `${valid}x`],
    // #819 review 7848956699 N3: 41 hex characters, which pins the {40} bound itself.
    ['41 hex characters (the {40} bound)', 'a'.repeat(41)],
  ])('R3: a commit with %s', (_label, commit) => {
    expect(rules(baseApp(), withEntry(0, { commit }))).toEqual(['R3']);
  });

  describe('R4: a code outside [1, 2100000000] or not an integer', () => {
    it.each([0, 2.5, MAX_VERSION_CODE + 1])('in a ledger entry: %s', (code) => {
      expect(rules(baseApp(), withEntry(1, { versionCode: code }))).toEqual(['R4']);
    });
    it.each([0, 2.5, MAX_VERSION_CODE + 1])('in app.json: %s', (code) => {
      expect(rules(baseApp(code), baseLedger())).toEqual(['R4']);
    });
  });

  it('R5: a build number that is not a decimal integer, or differs from its code', () => {
    expect(rules(baseApp(3, '3a'), baseLedger())).toEqual(['R5']);
    expect(rules(baseApp(3, '03'), baseLedger())).toEqual(['R5']);
    expect(rules(baseApp(3, '2'), baseLedger())).toEqual(['R5']);
    expect(rules(baseApp(), withEntry(1, { iosBuildNumber: '1' }))).toEqual(['R5']);
  });

  it('R6: codes that do not increase in file order (codes and build numbers only; schemas stay)', () => {
    const swapped = baseLedger();
    Object.assign(swapped[0] ?? {}, { versionCode: 2, iosBuildNumber: '2' });
    Object.assign(swapped[1] ?? {}, { versionCode: 1, iosBuildNumber: '1' });
    expect(rules(baseApp(), swapped)).toEqual(['R6']);
    expect(rules(baseApp(), withEntry(1, { versionCode: 1, iosBuildNumber: '1' }))).toEqual(['R6']);
  });

  it('R7: app.json level with the highest listed code (the state of main before #753) or below it', () => {
    expect(rules(baseApp(2, '2'), baseLedger())).toEqual(['R7']);
    expect(rules(baseApp(1, '1'), baseLedger())).toEqual(['R7']);
    expect(rules(baseApp(3, '3'), [...baseLedger(), clone(BURNED)])).toEqual(['R7']);
  });

  it('R8: two releases with one tag', () => {
    expect(rules(baseApp(), withEntry(1, { tag: 'v0.1.0-rc.1' }))).toEqual(['R8']);
  });

  it('R9: a schemaVersion that goes down in file order; an equal one passes', () => {
    expect(rules(baseApp(), withEntry(1, { schemaVersion: 2 }), 45)).toEqual(['R9']);
    expect(rules(baseApp(), withEntry(1, { schemaVersion: 3 }), 45)).toEqual([]);
  });

  it('R10: a version that is not x.y.z[-pre] (a tag is not a version)', () => {
    expect(rules(baseApp(), withEntry(0, { version: 'v0.1.0' }))).toEqual(['R10']);
    for (const version of ['', '0.1', '0.2.0-', '0.2.0-rc 1']) expect(rules(baseApp(), withEntry(0, { version })), version).toEqual(['R10']);
  });

  it('R11: SCHEMA_VERSION below the last listed schemaVersion (a reverted schema bump)', () => {
    expect(rules(baseApp(), baseLedger(), 3)).toEqual(['R11']);
    expect(rules(baseApp(), baseLedger(), 4)).toEqual([]);
  });

  it('names where and why in each message', () => {
    expect(checkReleaseVersions(baseApp(2, '2'), baseLedger(), 45)).toEqual([
      { rule: 'R7', message: 'app.json versionCode 2 is not above the highest listed code 2: it is burned' },
    ]);
  });
});
