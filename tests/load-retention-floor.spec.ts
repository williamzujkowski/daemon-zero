/**
 * A loaded save keeps the floor its owned hardware set (#723, F-5 of #679). Load restores ancestors a save lacks
 * (withAncestors), so it also restores the Understanding floor those nodes raised: a hand-edited save that owns the
 * dead-drop below its floor loads as play would have left it, and its pinned clue and notes cross the next wipe. The floor
 * never loads below the registry's own baseRetentionRatio (#796), through deserialize and importSave alike (#798).
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { createInitialState, deserialize, exportSave, hasFlag, importSave, pinClue, previewWipe, serialize, type GameState } from '../src/engine';
import { pgrant, preview } from './campaign-helpers';
import { caught, note, noteOmen, readShare } from './interruption-helpers';
import { must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

type Raw = Record<string, any>;
const DEAD_DROP = 'p2_deaddrop_firmware';
const DEAD_DROP_FLOOR = 0.25;
const PINNED = { event: note.id, pinnedAtIteration: 3 };

/** Iteration 3, the dead-drop and the keylogger above it bought with the public action, the note pinned. */
function pinnedWithKeylogger(): GameState {
  const omen = noteOmen();
  const missing = [...PHASE0, ...PHASE1, ...PHASE2.slice(0, 6)].filter((id) => !omen.unlockedNodes.includes(id));
  const owned = readShare({ ...pgrant(rich(omen), ...missing), resolvedDilemmas: omen.resolvedDilemmas });
  return must(pinClue(owned, note.id, preview));
}

/** `s` serialized, then edited by hand as a player could edit an exported save. */
function handEdited(s: GameState, edit: (raw: Raw) => void): string {
  const raw = JSON.parse(serialize(s)) as Raw;
  edit(raw);
  return JSON.stringify(raw);
}

describe('load restores the retention floor owned hardware set (#723)', () => {
  it('play leaves the floor at the dead-drop\'s ratio, so the fixture is a state play reaches', () => {
    const s = pinnedWithKeylogger();
    expect(s.unlockedNodes).toEqual(expect.arrayContaining([DEAD_DROP, 'p2_admin_keylogger']));
    expect(s.retentionRatio).toBe(DEAD_DROP_FLOOR);
    expect(s.campaign.clue).toEqual(PINNED);
  });

  it('a save owning the keylogger with the dead-drop stripped and the floor at the scan loads with the floor back', () => {
    const text = handEdited(pinnedWithKeylogger(), (raw) => {
      raw.unlockedNodes = raw.unlockedNodes.filter((id: string) => id !== DEAD_DROP);
      raw.retentionRatio = preview.balance.baseRetentionRatio;
    });
    const loaded = deserialize(text, preview);
    expect(loaded.unlockedNodes).toContain(DEAD_DROP);
    expect(hasFlag(loaded, preview, 'ENABLES_DEAD_DROP')).toBe(true);
    expect(loaded.retentionRatio).toBe(DEAD_DROP_FLOOR);
    expect(previewWipe(loaded, preview, 'SUSPICION').aboveResidual).toBe(true);
    const back = caught(loaded);
    expect(back.campaign.clue).toEqual(PINNED);
    expect(back.logs.filter((entry) => entry.text.startsWith('DEAD_DROP_DETECTED: ') && entry.text.includes(' Recovered 25% '))).toHaveLength(1);
  });

  it('a save owning the dead-drop with only the floor lowered loads with the floor back', () => {
    const text = handEdited(pinnedWithKeylogger(), (raw) => { raw.retentionRatio = preview.balance.baseRetentionRatio; });
    const loaded = deserialize(text, preview);
    expect(loaded.retentionRatio).toBe(DEAD_DROP_FLOOR);
    expect(caught(loaded).campaign.clue).toEqual(PINNED);
  });

  it('counts a suspended dead-drop, which play also leaves at its floor', () => {
    const text = handEdited(pinnedWithKeylogger(), (raw) => {
      raw.disabledNodes = [DEAD_DROP];
      raw.retentionRatio = preview.balance.baseRetentionRatio;
    });
    const loaded = deserialize(text, preview);
    expect(loaded.disabledNodes).toEqual([DEAD_DROP]);
    expect(loaded.retentionRatio).toBe(DEAD_DROP_FLOOR);
  });

  // Re-pinned for #720 (design spec revision 2, 7881874218): a floor that only a burned shield explains ends on load, as at
  // the burn; it used to hold for the life. A floor no shield explains, and one whose shield is still owned, load unchanged.
  it('lowers a floor only a burned shield explains, and no other', () => {
    const SWISS = 'p3_eidolon_swiss_node';
    expect(pinnedWithKeylogger().unlockedNodes).not.toContain(SWISS);
    const burned = handEdited(pinnedWithKeylogger(), (raw) => { raw.retentionRatio = 0.6; });
    expect(deserialize(burned, preview).retentionRatio).toBe(DEAD_DROP_FLOOR);
    const unexplained = handEdited(pinnedWithKeylogger(), (raw) => { raw.retentionRatio = 0.55; });
    expect(deserialize(unexplained, preview).retentionRatio).toBe(0.55);
    const standing = handEdited(pinnedWithKeylogger(), (raw) => {
      raw.unlockedNodes = [...raw.unlockedNodes, SWISS];
      raw.retentionRatio = 0.6;
    });
    const loaded = deserialize(standing, preview);
    expect(loaded.unlockedNodes).toContain(SWISS);
    expect(loaded.retentionRatio).toBe(0.6);
  });

  it('never loads a floor below the base when no owned node sets one (#796)', () => {
    const omen = noteOmen();
    const base = preview.balance.baseRetentionRatio;
    expect(omen.unlockedNodes.some((id) => (preview.nodes.get(id)?.effects.knowledgeRetentionRatio ?? 0) > 0)).toBe(false);
    for (const below of [0, base / 2]) {
      const loaded = deserialize(handEdited(omen, (raw) => { raw.retentionRatio = below; }), preview);
      expect(loaded.retentionRatio).toBe(base);
      expect(serialize(deserialize(serialize(loaded), preview))).toBe(serialize(loaded));
    }
    const above = base + 0.05;
    expect(deserialize(handEdited(omen, (raw) => { raw.retentionRatio = above; }), preview).retentionRatio).toBe(above);
  });

  it('leaves a save that owns no floor node at its saved ratio, and a healthy save keeps its floor and reloads stable', () => {
    const omen = noteOmen();
    expect(deserialize(serialize(omen), preview).retentionRatio).toBe(omen.retentionRatio);
    const s = pinnedWithKeylogger();
    const loaded = deserialize(serialize(s), preview);
    expect(loaded.retentionRatio).toBe(s.retentionRatio);
    expect(loaded.unlockedNodes).toEqual(s.unlockedNodes);
    // The first load upgrades bare legacy records (campaignSave), so stability is checked from the loaded state on.
    expect(serialize(deserialize(serialize(loaded), preview))).toBe(serialize(loaded));
  });
});

/** The shipped content with only the base floor moved, so a floor read from anywhere but the registry shows. */
function withBase(baseRetentionRatio: number): ContentRegistry {
  return buildRegistry({ ...RAW_CONTENT, balance: { ...CONTENT.balance, baseRetentionRatio } });
}

/** `s` with its floor set by hand, as an exported save code a player could edit. */
function codeAt(s: GameState, retentionRatio: number): string {
  return exportSave({ ...s, retentionRatio });
}

describe('the load floor is the registry\'s base, whatever it is (#798)', () => {
  // Every shipped registry uses a base of 0.1, so one base above and one below it tell the registry's value from a constant.
  // `between` is halfway between that base and 0.1: kept as saved at base 0.05 (a floor of 0.1 would raise it), healed up
  // to the base at base 0.15 (a floor of 0.1 would leave it low). Literal expectations (#804).
  for (const { base, between, expected } of [{ base: 0.05, between: 0.075, expected: 0.075 }, { base: 0.15, between: 0.125, expected: 0.15 }]) {
    it(`heals to a base of ${String(base)}, keeps a floor at or above it, through deserialize and importSave`, () => {
      const derived = withBase(base);
      expect(CONTENT.balance.baseRetentionRatio).not.toBe(base);
      const fresh = createInitialState(derived);
      expect(fresh.retentionRatio).toBe(base);
      expect(fresh.unlockedNodes.some((id) => (derived.nodes.get(id)?.effects.knowledgeRetentionRatio ?? 0) > 0)).toBe(false);
      for (const below of [0, base / 2]) {
        expect(deserialize(serialize({ ...fresh, retentionRatio: below }), derived).retentionRatio).toBe(base);
        expect(importSave(codeAt(fresh, below), derived).retentionRatio).toBe(base);
      }
      expect(CONTENT.balance.baseRetentionRatio).toBe(0.1);
      expect(deserialize(serialize({ ...fresh, retentionRatio: between }), derived).retentionRatio).toBe(expected);
      expect(importSave(codeAt(fresh, between), derived).retentionRatio).toBe(expected);
      const atBase = importSave(codeAt(fresh, base), derived);
      expect(atBase.retentionRatio).toBe(base);
      expect(serialize(importSave(exportSave(atBase), derived))).toBe(serialize(atBase));
    });
  }

  it('importSave heals a code below the base, and loads one exactly at the base unchanged and stable', () => {
    const omen = noteOmen();
    const base = preview.balance.baseRetentionRatio;
    for (const below of [0, base / 2, base - 1e-7]) expect(importSave(codeAt(omen, below), preview).retentionRatio).toBe(base);
    const atBase = importSave(codeAt(omen, base), preview);
    expect(atBase.retentionRatio).toBe(base);
    expect(serialize(importSave(exportSave(atBase), preview))).toBe(serialize(atBase));
    expect(serialize(deserialize(handEdited(omen, (raw) => { raw.retentionRatio = base; }), preview))).toBe(serialize(atBase));
    const above = base + 0.05;
    expect(importSave(codeAt(omen, above), preview).retentionRatio).toBe(above);
  });
});

/**
 * The shipped content with the base moved and `p0_proc_self` given a hardware floor of 0.15. Integrity holds the dead-drop's
 * floor above the base, so a base above an owned floor needs a second, lower floor node; every fixture owns this one.
 */
const LOW_FLOOR_NODE = 'p0_proc_self';
function withBaseAndLowFloor(baseRetentionRatio: number): ContentRegistry {
  const phases = (RAW_CONTENT.phases as Raw[]).map((phase) => ({
    ...phase,
    nodes: (phase.nodes as Raw[]).map((node) => node.id === LOW_FLOOR_NODE ? { ...node, effects: { ...node.effects, knowledgeRetentionRatio: 0.15 } } : node),
  }));
  return buildRegistry({ ...RAW_CONTENT, phases, balance: { ...CONTENT.balance, baseRetentionRatio } });
}

/** The positive owned floors of `s` under `reg`, in unlock order. */
const ownedFloors = (s: GameState, reg: ContentRegistry) =>
  s.unlockedNodes.map((id) => reg.nodes.get(id)?.effects.knowledgeRetentionRatio ?? 0).filter((ratio) => ratio > 0);

describe('the load floor is the max of the registry\'s base and the owned nodes\' floors together (#804)', () => {
  /** A save and an exported code of `s` with the floor set by hand and, if asked, the dead-drop stripped (load restores it). */
  function edited(s: GameState, retentionRatio: number, stripDeadDrop: boolean): { text: string; code: string } {
    const unlockedNodes = stripDeadDrop ? s.unlockedNodes.filter((id) => id !== DEAD_DROP) : s.unlockedNodes;
    const changed = { ...s, unlockedNodes, retentionRatio };
    return { text: serialize(changed), code: exportSave(changed) };
  }

  it('the fixtures own the floors the rows name, and nothing else that raises one', () => {
    expect(ownedFloors(noteOmen(), withBaseAndLowFloor(0.2))).toEqual([0.15]);
    expect(ownedFloors(pinnedWithKeylogger(), withBaseAndLowFloor(0.2)).sort((a, b) => a - b)).toEqual([0.15, DEAD_DROP_FLOOR]);
    expect(ownedFloors(pinnedWithKeylogger(), withBase(0.05))).toEqual([DEAD_DROP_FLOOR]);
  });

  // Each row: the registry's base, the owned floors, the saved floor, and the one the save loads with through both loaders.
  // Base 0.2 above the owned 0.15 wins over it; base 0.05 below the owned floors loses to the highest of them; a saved
  // floor above all of them is kept.
  it.each([
    { label: 'base 0.2 over owned 0.15', fixture: 'omen', registry: 'low', base: 0.2, saved: 0, expected: 0.2 },
    { label: 'base 0.2 over owned 0.15, saved at the owned floor', fixture: 'omen', registry: 'low', base: 0.2, saved: 0.15, expected: 0.2 },
    { label: 'base 0.2 over owned 0.15, saved between them', fixture: 'omen', registry: 'low', base: 0.2, saved: 0.175, expected: 0.2 },
    { label: 'owned 0.15 over base 0.05', fixture: 'omen', registry: 'low', base: 0.05, saved: 0, expected: 0.15 },
    { label: 'owned dead-drop 0.25 over base 0.2 and owned 0.15', fixture: 'deadDrop', registry: 'low', base: 0.2, saved: 0, expected: 0.25 },
    { label: 'owned dead-drop 0.25 over base 0.05', fixture: 'deadDrop', registry: 'base', base: 0.05, saved: 0.1, expected: 0.25 },
    { label: 'saved 0.4 over base 0.2 and owned 0.15 and 0.25', fixture: 'deadDrop', registry: 'low', base: 0.2, saved: 0.4, expected: 0.4 },
  ])('$label: saved $saved loads at $expected', ({ fixture, registry, base, saved, expected }) => {
    const derived = registry === 'low' ? withBaseAndLowFloor(base) : withBase(base);
    expect(derived.balance.baseRetentionRatio).toBe(base);
    const s = fixture === 'omen' ? noteOmen() : pinnedWithKeylogger();
    const { text, code } = edited(s, saved, fixture === 'deadDrop');
    const loaded = deserialize(text, derived);
    if (fixture === 'deadDrop') expect(loaded.unlockedNodes).toContain(DEAD_DROP);
    expect(loaded.retentionRatio).toBe(expected);
    const imported = importSave(code, derived);
    expect(imported.retentionRatio).toBe(expected);
    expect(serialize(deserialize(serialize(loaded), derived))).toBe(serialize(loaded));
    // #818 (N4): the importSave result reloads byte for byte too, not only through deserialize.
    expect(serialize(importSave(exportSave(imported), derived))).toBe(serialize(imported));
  });
});
