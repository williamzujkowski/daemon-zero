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
    expect(serialize(reload(loaded))).toBe(serialize(loaded));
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
  });
});
