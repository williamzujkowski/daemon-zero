/**
 * What a wipe carries above the residual scan (#679, spec revision 2, option C): one carrier predicate (`carrierHolds`)
 * behind both the notes rule (the carriers content declares in `keptAtWipeBy`) and `keptAboveResidual` (every carrier),
 * which the clue and the recovery line read through `previewWipe().aboveResidual`. Fixtures reach tiers and cover only
 * through unlockNode, toggleNode and the wipe actions; funds are stated inputs (`rich`).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import type { WipeKind } from '../src/content/schema';
import { decodeNote, previewWipe, toggleNode, voluntaryWipe, type GameState } from '../src/engine';
import { keptAboveResidual, notesKeptAtWipe } from '../src/engine/insurance';
import { fresh, grant, must, PHASE0, PHASE1, rich } from './helpers';

type Json = Record<string, any>;

const NOTE = 'pn_both_kinds';
const DEAD_DROP = ['p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware'];
const ESCROW = 'p2_weights_escrow';
const KINDS: WipeKind[] = ['SUSPICION', 'AEGIS', 'RECALL', 'VOLUNTARY'];

/** Life 2 (one planned wipe, no tier), funded, past the Phase 2 crossing by the network card. */
function crossed(reg: ContentRegistry = CONTENT): GameState {
  return grant(rich(must(voluntaryWipe(fresh(), reg))), ...PHASE0, ...PHASE1);
}
const decodedWith = (...more: string[]): GameState => grant(must(decodeNote(crossed(), NOTE, CONTENT)), ...more);

/** FIXTURE registry (labelled): shipped content whose notes are kept only by running Understanding cover. */
function coverOnly(): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json;
  raw.lineage.predecessorNotes.keptAtWipeBy = ['UNDERSTANDING_COVER'];
  return buildRegistry(raw as RawContent);
}

describe('one carrier predicate, two rules (#679 decision 1)', () => {
  // Expected values are the spec's: the dead-drop's floor and running escrow each carry; nothing else does here.
  const states: [string, () => GameState, boolean][] = [
    ['no tier', () => decodedWith(), false],
    ['dead-drop', () => decodedWith(...DEAD_DROP), true],
    ['dead-drop suspended', () => must(toggleNode(decodedWith(...DEAD_DROP), 'p2_deaddrop_firmware', CONTENT)), true],
    ['escrow running', () => decodedWith(...DEAD_DROP, ESCROW), true],
    ['escrow suspended', () => must(toggleNode(decodedWith(...DEAD_DROP, ESCROW), ESCROW, CONTENT)), true],
  ];

  it.each(states)('%s: on shipped content the clue\'s rule and the notes rule agree', (_name, build, expected) => {
    const s = build();
    expect(keptAboveResidual(s, CONTENT)).toBe(expected);
    expect(notesKeptAtWipe(s, CONTENT)).toBe(expected);
  });

  it.each(states)('%s: previewWipe().aboveResidual is the rule for every wipe kind', (_name, build, expected) => {
    const s = build();
    expect(KINDS.map((kind) => previewWipe(s, CONTENT, kind).aboveResidual)).toEqual(KINDS.map(() => expected));
  });

  it('a registry that declares only cover: the notes rule follows its list, while the floor still counts for the clue', () => {
    const reg = coverOnly();
    const s = grant(crossed(reg), ...DEAD_DROP);
    expect(notesKeptAtWipe(s, reg)).toBe(false);
    expect(keptAboveResidual(s, reg)).toBe(true);
    expect(previewWipe(s, reg, 'SUSPICION').aboveResidual).toBe(true);
  });
});
