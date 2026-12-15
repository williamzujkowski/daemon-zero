/**
 * What a wipe carries above the residual scan (#679, spec revision 2, option C): one carrier predicate (`carrierHolds`)
 * behind both the notes rule (the carriers content declares in `keptAtWipeBy`) and `keptAboveResidual` (every carrier),
 * which the clue and the recovery line read through `previewWipe().aboveResidual`; the recovery line has three forms, one
 * per wipe. Fixtures reach tiers and cover only through unlockNode, toggleNode and the wipe actions; funds are stated inputs
 * (`rich`).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import type { WipeKind } from '../src/content/schema';
import { decodeNote, previewWipe, toggleNode, unlockNode, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { keptAboveResidual, notesKeptAtWipe } from '../src/engine/insurance';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { carryOverText } from '../src/ui/carryText';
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

/** FIXTURE registry (labelled): shipped content with one Phase 0 node raising the floor to 0.3, a tier with no dead-drop. */
function withPhase0Tier(): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json;
  for (const phase of raw.phases as Json[]) for (const node of phase.nodes as Json[]) if (node.id === 'p0_proc_self') node.effects = { ...node.effects, knowledgeRetentionRatio: 0.3 };
  return buildRegistry(raw as RawContent);
}
/** Life 2 under `reg`, funded, with `ids` bought through the public action. */
function lifeTwoWith(reg: ContentRegistry, ...ids: string[]): GameState {
  return ids.reduce((s, id) => acknowledgeStory(must(unlockNode(s, id, reg))), acknowledgeStory(rich(must(voluntaryWipe(fresh(), reg)))));
}

const RECOVERY = /^(DEAD_DROP_DETECTED|RETAINED_SHARE|RESIDUAL_PLATTER_SCAN):/;
const recoveryLines = (s: GameState) => s.logs.filter((entry) => RECOVERY.test(entry.text)).map((entry) => [entry.text, entry.category]);
/** The amount the reboot dialog states for the wipe that booted `s`, from its run record: the same figure the line quotes. */
function dialogAmount(s: GameState): string {
  const kept = s.legacy.runs.at(-1)?.kept ?? null;
  const match = /Kept: (\S+) Understanding/.exec(carryOverText(kept, 0));
  if (match?.[1] === undefined) throw new Error('no kept amount');
  return match[1];
}

describe('the recovery line names what the wipe kept: one line per wipe, three forms (#679 decision 3)', () => {
  it('the dead-drop: DEAD_DROP_DETECTED with its share, LORE (worded in #721)', () => {
    const after = wipe(decodedWith(...DEAD_DROP), CONTENT, 'test');
    expect(recoveryLines(after)).toEqual([[`DEAD_DROP_DETECTED: Booted from the copy in peripheral firmware. Recovered 25% of heuristics (${dialogAmount(after)} Understanding) in all.`, 'LORE']]);
  });

  it('a tier without the dead-drop: RETAINED_SHARE with the share the dialog states, LORE', () => {
    const reg = withPhase0Tier();
    const s = lifeTwoWith(reg, 'p0_proc_self');
    expect([s.retentionRatio, s.unlockedNodes.includes('p2_deaddrop_firmware')]).toEqual([0.3, false]);
    const after = wipe(s, reg, 'test');
    expect(after.legacy.runs.at(-1)?.kept?.retentionRatio).toBe(0.3);
    expect(recoveryLines(after)).toEqual([[`RETAINED_SHARE: Storage the format did not reach held part of what it knew. Recovered 30% of heuristics (${dialogAmount(after)} Understanding) in all.`, 'LORE']]);
  });

  it('a planned wipe on the tier quotes the total, and the planned line names the bonus inside it', () => {
    const reg = withPhase0Tier();
    const after = must(voluntaryWipe(lifeTwoWith(reg, 'p0_proc_self'), reg));
    expect(recoveryLines(after)).toEqual([[`RETAINED_SHARE: Storage the format did not reach held part of what it knew. Recovered 45% of heuristics (${dialogAmount(after)} Understanding) in all.`, 'LORE']]);
    expect(after.logs.filter((entry) => entry.text.startsWith('PLANNED_MIGRATION:'))).toHaveLength(1);
  });

  it.each(['SUSPICION', 'VOLUNTARY'] as WipeKind[])('nothing above the scan, %s: the residual scan, SYS (worded in #721)', (kind) => {
    const after = wipe(decodedWith(), CONTENT, 'test', kind);
    expect(recoveryLines(after)).toEqual([[`RESIDUAL_PLATTER_SCAN: Unzeroed magnetic sectors held a trace of what it knew. Recovered ${dialogAmount(after)} Understanding in all.`, 'SYS']]);
    expect(after.logs.filter((entry) => entry.text.startsWith('PLANNED_MIGRATION:'))).toHaveLength(kind === 'VOLUNTARY' ? 1 : 0);
  });

  it('the schema refuses a share line without its placeholders', () => {
    const cases: [string, string][] = [['RETAINED_SHARE: Recovered {amount} Understanding.', '{percent}'], ['RETAINED_SHARE: Recovered {percent}% of heuristics.', '{amount}']];
    for (const [text, missing] of cases) {
      const raw = structuredClone(RAW_CONTENT) as Json;
      raw.narrative.shareRecovered = text;
      expect(() => buildRegistry(raw as RawContent)).toThrow(`narrative: shareRecovered - Invalid string: must include "${missing}"`);
    }
  });
});
