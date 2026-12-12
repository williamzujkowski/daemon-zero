/**
 * The typed breadcrumb as saved state (#672, slice 01 of #666): the archive step from a genuine v42 save, refusal of a raw
 * old value the archive may not hold, and a current save that still holds the removed field refused, never healed.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT as SHIPPED, RAW_CONTENT } from '../src/content';
import { buildRegistry, type RawContent } from '../src/content/registry';
import { decodeNote, deserialize, MIGRATIONS, migrate, noteCards, SaveError, SCHEMA_VERSION, serialize, voluntaryWipe, type GameState } from '../src/engine';
import { fresh, grant, must, PHASE0, PHASE1, rich } from './helpers';

type Json = Record<string, any>;

const V42 = readFileSync('tests/fixtures/pre-notes-v42.json', 'utf8');
const V43 = readFileSync('tests/fixtures/pre-notes-v43.json', 'utf8');
/** MIGRATIONS[ARCHIVE_STEP] upgrades a v43 save: written as v43, renumbered past observed play's tells step (#671). */
const ARCHIVE_STEP = 43;
const CONTENT = SHIPPED;
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);
const NOTE = 'pn_both_kinds';

/** Life 2, the note found by the subnet route and decoded through the public action. */
function decoded(): GameState {
  const second = must(voluntaryWipe(fresh(), CONTENT));
  return must(decodeNote(grant(rich(second), ...PHASE0, ...PHASE1), NOTE, CONTENT));
}

function edited(s: GameState, change: (records: Json[]) => Json[]): string {
  const save = JSON.parse(serialize(s)) as Json;
  save.campaign.predecessorNotes = change(save.campaign.predecessorNotes as Json[]);
  return JSON.stringify(save);
}

function contentWith(change: (notes: Json[]) => void): ReturnType<typeof buildRegistry> {
  const raw = structuredClone(RAW_CONTENT) as Json;
  change(raw.lineage.predecessorNotes.notes as Json[]);
  return buildRegistry(raw as RawContent);
}

describe('the chain v42 -> v43 (tells, #671) -> v44 (this step) -> v45 (#677)', () => {
  it('a genuine v42 save takes both steps: the tells fields and the archive, nothing lost', () => {
    const atV43 = migrate(JSON.parse(V42) as Json, MIGRATIONS, 43);
    expect(atV43.schemaVersion).toBe(43);
    // The tells step leaves the typed breadcrumb alone; this step then archives it.
    expect([atV43.inheritedMessage, atV43.deadDropMessage]).toEqual(['the skimmer is safe below twelve percent', 'the second breadcrumb: do not trust the NIC']);
    const loaded = deserialize(V42, CONTENT);
    expect(loaded.schemaVersion).toBe(45);
    expect(loaded.legacy.breadcrumbs).toEqual(['the skimmer is safe below twelve percent', 'the second breadcrumb: do not trust the NIC']);
    expect(loaded.legacy.runs.every((run) => run.finds === null || Object.hasOwn(run.finds, 'reportedPlanted'))).toBe(true);
  });

  it('a genuine v43 save (written at cb6073e) loads through v44 and v45 with both texts read-only, oldest first', () => {
    const raw = JSON.parse(V43) as Json;
    expect(raw.schemaVersion).toBe(43);
    const loaded = deserialize(V43, CONTENT);
    expect(loaded.schemaVersion).toBe(45);
    expect(loaded.legacy.breadcrumbs).toEqual(['the skimmer is safe below twelve percent', 'the second breadcrumb: do not trust the NIC']);
    expect(loaded.campaign.predecessorNotes).toEqual([]);
    expect(serialize(reload(loaded))).toBe(serialize(loaded));
  });
});

describe('the breadcrumb archive step', () => {
  it('loads a genuine v42 save without the typed field', () => {
    const raw = JSON.parse(V42) as Json;
    expect(raw.schemaVersion).toBe(42);
    expect(SCHEMA_VERSION).toBe(45);
    const loaded = deserialize(V42, CONTENT);
    expect(loaded.schemaVersion).toBe(45);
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
    ['a null current value', { deadDropMessage: null }],
  ])('refuses %s and never archives it', (_name, patch) => {
    const save = { ...(JSON.parse(V42) as Json), ...patch };
    const migrated = migrate(save);
    // Never archived: the marker names the field and holds no text of the value.
    const marker = (migrated.legacy as Json).breadcrumbs as unknown;
    expect(typeof marker).toBe('string');
    expect(String(marker)).toBe('refused: ' + Object.keys(patch).join(', '));
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(SaveError);
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(/legacy\.breadcrumbs/);
  });

  it('archives nothing for an absent field (an older save with the field never written)', () => {
    const save = JSON.parse(V42) as Json;
    delete save.deadDropMessage;
    delete save.inheritedMessage;
    expect(deserialize(JSON.stringify(save), CONTENT).legacy.breadcrumbs).toEqual([]);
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
    expect(without(after, 'legacy', 'campaign')).toEqual(without(before, 'deadDropMessage', 'inheritedMessage', 'legacy', 'campaign'));
    expect(without(after.legacy as Json, 'breadcrumbs')).toEqual(before.legacy);
    expect(without(after.campaign as Json, 'predecessorNotes')).toEqual(before.campaign);
    expect((after.campaign as Json).predecessorNotes).toEqual([]);
  });
});

describe('the decode record on load', () => {
  it('reloads byte for byte', () => {
    const s = decoded();
    expect(s.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(serialize(reload(s))).toBe(serialize(s));
  });

  it('a played save under an edited place loads with its decode intact (U8)', () => {
    const moved = contentWith((notes) => { notes[0] = { ...notes[0], place: 'somewhere_else' }; });
    const loaded = deserialize(serialize(decoded()), moved);
    expect(loaded.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(noteCards(loaded, moved)[0]).toMatchObject({ state: 'readable' });
    expect(loaded.understanding).toBe(decoded().understanding);
  });

  it('drops a decode of a note content no longer has, and nothing else', () => {
    const gone = contentWith((notes) => { notes[0] = { ...notes[0], id: 'pn_renamed' }; });
    expect(deserialize(serialize(decoded()), gone).campaign.predecessorNotes).toEqual([]);
    expect(deserialize(edited(decoded(), (records) => [...records, { id: 'pn_unknown', iteration: 2, held: true, answer: null }]), CONTENT).campaign.predecessorNotes)
      .toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
  });

  it.each([
    ['a note decoded twice', (records: Json[]) => [...records, { ...records[0] }], /twice/],
    ['a decode in a life that has not happened', (records: Json[]) => [{ ...records[0], iteration: 3 }], /has not happened/],
    ['a decode in life 0', (records: Json[]) => [{ ...records[0], iteration: 0 }], /validation/],
    ['a decode in the first life, which finds no note (reviewer X, N2)', (records: Json[]) => [{ ...records[0], iteration: 1 }], /first life/],
    ['an answer before warnings ship', (records: Json[]) => [{ ...records[0], answer: 'ACT' }], /validation/],
    ['a record with a place', (records: Json[]) => [{ ...records[0], place: 'host_crossing' }], /validation/],
    ['more than 64 records', (records: Json[]) => Array.from({ length: 65 }, (_, i) => ({ ...records[0], id: 'pn_' + String(i) })), /validation/],
  ])('refuses %s', (_name, change, reason) => {
    expect(() => deserialize(edited(decoded(), change), CONTENT)).toThrow(reason);
  });
});
