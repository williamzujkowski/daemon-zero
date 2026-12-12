/**
 * The typed breadcrumb as saved state (#672, slice 01 of #666): the archive step from a genuine v42 save, refusal of a raw
 * old value the archive may not hold, and a current save that still holds the removed field refused, never healed.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { deserialize, MIGRATIONS, migrate, SaveError, SCHEMA_VERSION, serialize, type GameState } from '../src/engine';
import { fresh } from './helpers';

type Json = Record<string, any>;

const V42 = readFileSync('tests/fixtures/pre-notes-v42.json', 'utf8');
/** MIGRATIONS[ARCHIVE_STEP] upgrades a v42 save. Renumbered when observed play slice 02 (#671) lands first. */
const ARCHIVE_STEP = 42;
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);

describe('the breadcrumb archive step', () => {
  it('loads a genuine v42 save without the typed field', () => {
    const raw = JSON.parse(V42) as Json;
    expect(raw.schemaVersion).toBe(42);
    expect(SCHEMA_VERSION).toBe(43);
    const loaded = deserialize(V42, CONTENT);
    expect(loaded.schemaVersion).toBe(43);
    expect(Object.hasOwn(loaded, 'deadDropMessage')).toBe(false);
    expect(Object.hasOwn(loaded, 'inheritedMessage')).toBe(false);
    // Both texts, read-only, the inherited (older) one first.
    expect(loaded.legacy.breadcrumbs).toEqual(['the skimmer is safe below twelve percent', 'the second breadcrumb: do not trust the NIC']);
    expect(serialize(reload(loaded))).toBe(serialize(loaded));
  });

  it('archives distinct non-blank values only, oldest first', () => {
    const step = (inheritedMessage: unknown, deadDropMessage: unknown) => {
      const save = { ...migrate(JSON.parse(V42) as Json, MIGRATIONS, ARCHIVE_STEP), inheritedMessage, deadDropMessage };
      return (MIGRATIONS[ARCHIVE_STEP]?.(save).legacy as Json).breadcrumbs as unknown;
    };
    expect(step(null, '')).toEqual([]);
    expect(step('   ', ' \n ')).toEqual([]);
    expect(step(null, 'only now')).toEqual(['only now']);
    expect(step('carried', 'carried')).toEqual(['carried']);
    expect(step('older', 'newer')).toEqual(['older', 'newer']);
    expect(step('keypad 4819 🛰️', '')).toEqual(['keypad 4819 🛰️']);
  });

  it.each([
    ['a non-string current value', { deadDropMessage: 7 }],
    ['a non-string inherited value', { inheritedMessage: ['x'] }],
    ['an over-long current value', { deadDropMessage: 'x'.repeat(1001) }],
    ['an over-long inherited value', { inheritedMessage: 'y'.repeat(1001) }],
    ['a missing current value', { deadDropMessage: undefined }],
  ])('refuses %s and never archives it', (_name, patch) => {
    const save = { ...(JSON.parse(V42) as Json), ...patch };
    const migrated = migrate(save);
    expect((migrated.legacy as Json).breadcrumbs ?? []).toEqual([]);
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(SaveError);
  });

  it('refuses an archive past its bounds', () => {
    const loaded = JSON.parse(serialize(deserialize(V42, CONTENT))) as Json;
    const three = { ...loaded, legacy: { ...loaded.legacy, breadcrumbs: ['a', 'b', 'c'] } };
    expect(() => deserialize(JSON.stringify(three), CONTENT)).toThrow(SaveError);
    const long = { ...loaded, legacy: { ...loaded.legacy, breadcrumbs: ['z'.repeat(1001)] } };
    expect(() => deserialize(JSON.stringify(long), CONTENT)).toThrow(SaveError);
  });

  it('refuses a current save that still holds the removed field', () => {
    const save = { ...(JSON.parse(serialize(fresh())) as Json), deadDropMessage: 'still here' };
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(SaveError);
    const inherited = { ...(JSON.parse(serialize(fresh())) as Json), inheritedMessage: null };
    expect(() => deserialize(JSON.stringify(inherited), CONTENT)).toThrow(SaveError);
  });

  it('writes nothing but its own fields', () => {
    const before = migrate(JSON.parse(V42) as Json, MIGRATIONS, ARCHIVE_STEP);
    const after = MIGRATIONS[ARCHIVE_STEP]?.(before) ?? {};
    const without = (save: Json, ...keys: string[]): Json => Object.fromEntries(Object.entries(save).filter(([key]) => !keys.includes(key)));
    expect(without(after, 'legacy')).toEqual(without(before, 'deadDropMessage', 'inheritedMessage', 'legacy'));
    expect(without(after.legacy as Json, 'breadcrumbs')).toEqual(before.legacy);
  });
});
