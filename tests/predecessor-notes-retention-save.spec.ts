/**
 * Save v45 (#677, option D of #666): a decode record says whether the current life holds the note. The v45 step grandfathers
 * every v44 decode as held (paid under slice 01's "free in every later life"), refuses a v44 record that already carries a
 * `held` key (no v44 build wrote one), and leaves a non-object record for the schema to refuse. On load, a note lost in the
 * life that decoded it is refused: only a wipe advances the life, so play cannot write it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { activateCampaignRules, decodeNote, deserialize, MIGRATIONS, migrate, noteCards, SaveError, SCHEMA_VERSION, serialize, voluntaryWipe, type GameState } from '../src/engine';
import { fresh, grant, must, PHASE0, PHASE1, reasonOf, rich } from './helpers';

type Json = Record<string, any>;

/** Engine-written at 447fee8 (save v44): life 2 decoded the note, a voluntary wipe without a dead-drop, life 3 crossed again. */
const V44 = readFileSync('tests/fixtures/pre-retention-v44.json', 'utf8');
const V43 = readFileSync('tests/fixtures/pre-notes-v43.json', 'utf8');
/** MIGRATIONS[RETENTION_STEP] upgrades a v44 save. */
const RETENTION_STEP = 44;
const NOTE = 'pn_both_kinds';
const TEXT = 'Out here some luck is real and some was set down for you to pick up. I took both kinds. I never learned to tell them apart, only that the second kind exists.';
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);

/** Life 2, the note found by the subnet route and decoded through the public action. */
function decoded(): GameState {
  return must(decodeNote(grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1), NOTE, CONTENT));
}

/** The raw v44 fixture with its decode records changed, still at v44. */
function v44With(change: (records: unknown[]) => unknown[]): Json {
  const raw = JSON.parse(V44) as Json;
  return { ...raw, campaign: { ...raw.campaign, predecessorNotes: change(raw.campaign.predecessorNotes as unknown[]) } };
}

function edited(s: GameState, change: (records: Json[]) => Json[]): string {
  const save = JSON.parse(serialize(s)) as Json;
  save.campaign.predecessorNotes = change(save.campaign.predecessorNotes as Json[]);
  return JSON.stringify(save);
}

describe('save v45', () => {
  it('is followed only by the identity step for the news scenes (#878, v46)', () => {
    expect(SCHEMA_VERSION).toBe(46);
  });

  it('a decode writes a held record', () => {
    expect(decoded().campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(serialize(reload(decoded()))).toBe(serialize(decoded()));
  });
});

describe('the v45 step', () => {
  it('a genuine v44 save (engine-written at 447fee8) migrates its life-2 decode to held, and life 3 reads it free', () => {
    const raw = JSON.parse(V44) as Json;
    expect(raw.schemaVersion).toBe(44);
    expect([raw.iteration, raw.campaign.predecessorNotes]).toEqual([3, [{ id: NOTE, iteration: 2, answer: null }]]);
    const loaded = deserialize(V44, CONTENT);
    expect(loaded.schemaVersion).toBe(46);
    expect(loaded.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(noteCards(loaded, CONTENT)).toEqual([expect.objectContaining({ id: NOTE, text: TEXT })]);
    expect(reasonOf(decodeNote(loaded, NOTE, CONTENT))).toMatch(/already/);
    expect(serialize(reload(loaded))).toBe(serialize(loaded));
  });

  it('the chain v43 -> v44 -> v45 carries an empty record through both steps', () => {
    const atV44 = migrate(JSON.parse(V43) as Json, MIGRATIONS, 44);
    expect(atV44.schemaVersion).toBe(44);
    expect((atV44.campaign as Json).predecessorNotes).toEqual([]);
    const loaded = deserialize(V43, CONTENT);
    expect(loaded.schemaVersion).toBe(46);
    expect(loaded.campaign.predecessorNotes).toEqual([]);
    expect(loaded.legacy.breadcrumbs).toEqual(['the skimmer is safe below twelve percent', 'the second breadcrumb: do not trust the NIC']);
  });

  it('writes nothing but each record\'s own held field', () => {
    const before = JSON.parse(V44) as Json;
    const after = MIGRATIONS[RETENTION_STEP]?.(before) ?? {};
    const without = (save: Json, key: string): Json => Object.fromEntries(Object.entries(save).filter(([name]) => name !== key));
    expect(without(after, 'campaign')).toEqual(without(before, 'campaign'));
    expect(without(after.campaign as Json, 'predecessorNotes')).toEqual(without(before.campaign as Json, 'predecessorNotes'));
    expect((after.campaign as Json).predecessorNotes).toEqual([{ id: NOTE, iteration: 2, answer: null, held: true }]);
  });

  it.each([
    ['held: true', true],
    ['held: false', false],
    ['held: null', null],
  ])('refuses a v44 record that already carries a key no v44 build wrote (%s), naming the field, never keeping it', (_name, value) => {
    const save = v44With((records) => records.map((record) => ({ ...(record as Json), held: value })));
    const migrated = migrate(save);
    const record = ((migrated.campaign as Json).predecessorNotes as Json[])[0] ?? {};
    // A marker, not the forged value and not a value the schema would take.
    expect(typeof record.held).toBe('string');
    expect(String(record.held)).toMatch(/^refused: /);
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(SaveError);
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(/campaign\.predecessorNotes\.0\.held/);
    // The message names the type the save held, never the marker's own (carried item from #666, 7655101030).
    expect(() => deserialize(JSON.stringify(save), CONTENT))
      .toThrow(`save failed validation: campaign.predecessorNotes.0.held refused: a v44 record cannot carry held (received ${value === null ? 'null' : typeof value})`);
  });

  it('leaves a non-object record for the schema to refuse', () => {
    const save = v44With(() => ['pn_both_kinds']);
    expect((migrate(save).campaign as Json).predecessorNotes).toEqual(['pn_both_kinds']);
    expect(() => deserialize(JSON.stringify(save), CONTENT)).toThrow(/campaign\.predecessorNotes\.0/);
  });
});

describe('the held record on load', () => {
  it.each([
    ['a note lost in the life that decoded it (only a wipe advances the life)', (records: Json[]) => [{ ...records[0], held: false }], /lost in the life that decoded it/],
    ['a non-boolean held', (records: Json[]) => [{ ...records[0], held: 'yes' }], /held/],
    ['a record without held', (records: Json[]) => [{ id: records[0]?.id, iteration: records[0]?.iteration, answer: null }], /held/],
  ])('refuses %s', (_name, change, reason) => {
    expect(() => deserialize(edited(decoded(), change), CONTENT)).toThrow(reason);
  });

  it('accepts a forged held: true: at most 250 Understanding of text that is never evidence', () => {
    const third = must(voluntaryWipe(decoded(), CONTENT));
    const forged = deserialize(edited(third, (records) => records.map((record) => ({ ...record, held: true }))), CONTENT);
    expect(forged.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
  });

  it('activation carries held as it stands, a held record and one a wipe released alike (Start Fresh: app-predecessor-notes-reset)', () => {
    const s = decoded();
    expect(must(activateCampaignRules(s, CONTENT)).campaign.predecessorNotes).toEqual(s.campaign.predecessorNotes);
    // A planned wipe without a tier loses the note: life 3 holds a record with held: false, and activation keeps it as it is.
    const lost = must(voluntaryWipe(s, CONTENT));
    expect(lost.narrativeRules).toBe('legacy');
    expect(lost.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: false, answer: null }]);
    expect(must(activateCampaignRules(lost, CONTENT)).campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: false, answer: null }]);
  });
});
