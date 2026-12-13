/**
 * Content without the predecessor notes (#672's baseline, which the historical reckless pins in tests/sim.spec.ts play)
 * still builds and plays: the notes' integrity rules and the engine's note paths pass over a registry with no manifest.
 * Those pins covered this in-process until #669 moved their runs to worker threads, so it is pinned here directly.
 */
import { describe, expect, it } from 'vitest';
import { ORIGINAL_RAW_CONTENT } from '../src/content';
import { checkNoteLeadIntegrity } from '../src/content/integrityNoteLeads';
import { checkPredecessorNoteIntegrity } from '../src/content/integrityPredecessorNotes';
import { createInitialState, previewWipe, unlockNode, voluntaryWipe, type GameState } from '../src/engine';
import { notesKeptAtWipe } from '../src/engine/insurance';
import { must, PHASE0, rich } from './helpers';
import { rawWithoutCard, withoutNotes } from './observation-sim-helpers';

const noteLines = (s: GameState): string[] => s.logs.map((entry) => entry.text).filter((text) => /^NOTE_/.test(text));

describe.each([
  ['production', withoutNotes(rawWithoutCard())],
  ['the original game', withoutNotes(rawWithoutCard(ORIGINAL_RAW_CONTENT))],
])('%s without the predecessor notes', (_name, reg) => {
  it('has no manifest, and the notes\' integrity rules find nothing to check', () => {
    expect(reg.lineage.predecessorNotes).toBeUndefined();
    expect(checkPredecessorNoteIntegrity(reg)).toEqual([]);
    expect(checkNoteLeadIntegrity(reg)).toEqual([]);
  });

  it('a purchase finds no note, and a wipe keeps, loses and logs none', () => {
    const root = PHASE0[0];
    if (root === undefined) throw new Error('no Phase 0 node');
    const bought = must(unlockNode(rich(createInitialState(reg)), root, reg));
    expect(bought.unlockedNodes).toContain(root);
    expect(noteLines(bought)).toEqual([]);
    expect(notesKeptAtWipe(bought, reg)).toBe(false);
    expect(previewWipe(bought, reg, 'VOLUNTARY').notes).toEqual({ kept: [], lost: [] });
    const next = must(voluntaryWipe(bought, reg));
    expect(next.iteration).toBe(bought.iteration + 1);
    expect(noteLines(next)).toEqual([]);
  });
});
