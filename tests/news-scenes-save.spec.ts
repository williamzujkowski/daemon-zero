/**
 * Save v46 (#878): the identity step. No field changed, so a v45 save loads equal to itself; the bump exists so a build
 * without the three scenes holds a save that met one on the newer-save screen, instead of calling it damaged.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { deserialize, exportSave, importSave, MIGRATIONS, migrate, SaveError, SaveVersionError, SCHEMA_VERSION, serialize, type GameState } from '../src/engine';
import { event } from './early-helpers';
import { commit, reachOmen, untilPresented } from './interruption-helpers';
import { quiet } from './minds-helpers';
import { must } from './helpers';

type Json = Record<string, any>;
const V45 = readFileSync('tests/fixtures/pre-news-scenes-v45.json', 'utf8');
const WEDDING = 'dil_20_workers_wedding', SIEVE = 'dil_21_cheap_sieve', VENDOR = 'dil_22_vendor_founder';
const SCENES = [WEDDING, SIEVE, VENDOR];

function thrown(run: () => unknown): unknown {
  try { run(); } catch (error) { return error; }
  throw new Error('expected a throw');
}

/** The old save, its night gone quiet, played to the wedding's omen and, with a choice, to the answer. */
function wedding(choice?: string): GameState {
  const loaded = deserialize(V45, CONTENT);
  const omen = reachOmen({ ...quiet(loaded, [WEDDING]), understanding: 450_000, suspicion: 5, nextEncounterAtSec: 1e9 }, WEDDING);
  return choice === undefined ? omen : must(commit(untilPresented(omen), choice, WEDDING));
}

/** The content a build before #878 ships: no scenes, no facts about them, no lines that read those facts. */
function contentBefore() {
  const raw = structuredClone(RAW_CONTENT) as Json;
  const facts = raw.campaign.facts as { id: string; event?: string }[];
  const gone = new Set<unknown>(facts.filter((fact) => fact.event !== undefined && SCENES.includes(fact.event)).map((fact) => fact.id));
  raw.dilemmas.dilemmas = (raw.dilemmas.dilemmas as { id: string }[]).filter((dilemma) => !SCENES.includes(dilemma.id));
  raw.campaign.facts = facts.filter((fact) => !gone.has(fact.id));
  raw.narrative.ambientChatter = raw.narrative.ambientChatter.filter((line: Json) => !gone.has(line.requirements?.campaignFact));
  return buildRegistry(raw as RawContent);
}

describe('save v46 (#878)', () => {
  it('is the current version', () => { expect(SCHEMA_VERSION).toBe(46); });

  it('a genuine v45 save (engine-written at 736e36f) loads equal to itself apart from the version, and round-trips', () => {
    expect(createHash('sha256').update(V45).digest('hex')).toBe('1b7291a2af22fbf7d98f8c4f02a1f6968dc9f54e36f175f992ec1dfbe66b5930');
    const raw = JSON.parse(V45) as Json;
    expect([raw.schemaVersion, raw.currentPhase]).toEqual([45, 3]);
    expect(migrate(raw, MIGRATIONS, 46)).toEqual({ ...raw, schemaVersion: 46 });
    const loaded = deserialize(V45, CONTENT);
    expect(JSON.parse(serialize(loaded))).toEqual({ ...raw, schemaVersion: 46 });
    expect(serialize(deserialize(serialize(loaded), CONTENT))).toBe(serialize(loaded));
    expect(serialize(importSave(exportSave(loaded), CONTENT))).toBe(serialize(loaded));
  });

  it('that save meets the wedding, and its omen and its answer survive a reload', () => {
    for (const state of [wedding(), wedding('attend')]) expect(serialize(deserialize(serialize(state), CONTENT))).toBe(serialize(state));
    expect(wedding('attend').campaign.events[WEDDING]).toMatchObject({ status: 'resolved', outcome: 'attend' });
  });

  it('every older fixture reaches 46', () => {
    const files = readdirSync('tests/fixtures').filter((name) => name.endsWith('.json') && /-v\d/.test(name));
    expect(files.length).toBeGreaterThan(40);
    const versions = new Set<number>();
    for (const name of files) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- names listed from the fixtures directory
      const raw = JSON.parse(readFileSync(`tests/fixtures/${name}`, 'utf8')) as Json;
      versions.add(raw.schemaVersion as number);
      expect(migrate(raw, MIGRATIONS, SCHEMA_VERSION).schemaVersion, name).toBe(46);
    }
    for (let version = 1; version <= 15; version++) expect(versions.has(version), `v${String(version)}`).toBe(true);
    expect(Math.max(...versions)).toBe(45);
  });
});

describe('why the version moved', () => {
  it('a build at v45 reads a v46 save as newer, never as damaged', () => {
    for (const state of [wedding(), wedding('hide_them')]) {
      const error = thrown(() => migrate(JSON.parse(serialize(state)) as Json, MIGRATIONS, 45));
      expect(error).toBeInstanceOf(SaveVersionError);
      expect(error).toMatchObject({ saveVersion: 46, buildVersion: 45 });
    }
  });

  it('without the bump that build would have refused it: its content does not know the scene', () => {
    const before = contentBefore();
    expect(() => deserialize(V45, before)).not.toThrow();
    for (const state of [wedding(), wedding('hide_them')]) {
      const error = thrown(() => deserialize(serialize(state), before));
      expect(error).toBeInstanceOf(SaveError);
      expect(error).not.toBeInstanceOf(SaveVersionError);
    }
  });
});

describe('hostile input about the new scenes', () => {
  const load = (change: (raw: Json) => void) => () => {
    const raw = JSON.parse(serialize(wedding('attend'))) as Json;
    change(raw);
    return deserialize(JSON.stringify(raw), CONTENT);
  };

  it('accepts the save it edits', () => { expect(load(() => undefined)).not.toThrow(); });

  it.each<[string, (raw: Json) => void]>([
    ['an outcome the scene never had', (raw) => { raw.campaign.events[WEDDING].outcome = 'cancel_it'; }],
    ['another scene\'s outcome', (raw) => { raw.campaign.events[WEDDING].outcome = 'close_file'; }],
    ['a record that is not an object', (raw) => { raw.campaign.events[WEDDING] = 'attend'; }],
    ['a record with a missing status', (raw) => { delete raw.campaign.events[WEDDING].status; }],
    ['a record from a later iteration', (raw) => { raw.campaign.events[WEDDING].sourceIteration = 99; }],
    ['a scene content does not have', (raw) => { raw.campaign.events.dil_23_not_shipped = raw.campaign.events[WEDDING]; }],
    ['a missing campaign', (raw) => { delete raw.campaign; }],
  ])('refuses %s', (_name, change) => { expect(load(change)).toThrow(SaveError); });

  it('the step adds nothing to a hostile v45 save: the same schema refuses it', () => {
    const raw = JSON.parse(V45) as Json;
    expect(() => deserialize(JSON.stringify({ ...raw, understanding: 'many' }), CONTENT)).toThrow(SaveError);
    expect(() => deserialize(JSON.stringify({ ...raw, schemaVersion: 45.5 }), CONTENT)).toThrow(SaveError);
    expect(() => deserialize('[]', CONTENT)).toThrow(SaveError);
  });

  it('declares the scenes the save keeps', () => { for (const id of SCENES) expect(event(id).campaign?.recurrence).toBe('once_per_campaign'); });
});
