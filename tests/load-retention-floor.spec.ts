/**
 * A loaded save keeps the floor its owned hardware set (#723, F-5 of #679). Load restores ancestors a save lacks
 * (withAncestors), so it also restores the Understanding floor those nodes raised: a hand-edited save that owns the
 * dead-drop below its floor loads as play would have left it, and its pinned clue and notes cross the next wipe.
 */
import { describe, expect, it } from 'vitest';
import { deserialize, hasFlag, pinClue, previewWipe, serialize, type GameState } from '../src/engine';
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

  it('never lowers a floor: one above every owned node (a burned source holds for the life) loads unchanged', () => {
    const text = handEdited(pinnedWithKeylogger(), (raw) => { raw.retentionRatio = 0.6; });
    expect(deserialize(text, preview).retentionRatio).toBe(0.6);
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
