/**
 * The forced-wipe retention bonus and the Understanding share cap (#705, spec revision 1 for #666, D3 to D7): a node's
 * `forcedWipeRetentionBonus` adds to the share every forced (not planned) wipe keeps, after floors and escrow; a planned
 * wipe keeps its own bonus instead, never both; every Understanding share is capped at `understandingShareCap`. States
 * are reached through public actions; the seams are understandingShare, previewWipe and wipe.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, RAW_CONTENT, type RawContent } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import type { WipeKind } from '../src/content/schema';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { decodeNote, previewWipe, understandingShare, unlockNode, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { fresh, grant, must, onHost, PHASE0, PHASE1, PHASE2, PHASE3, reg, rich, withoutDilemmas } from './helpers';

const KINDS: readonly WipeKind[] = ['SUSPICION', 'AEGIS', 'RECALL', 'VOLUNTARY'];
const DEAD_DROP = 'p2_deaddrop_firmware', ESCROW = 'p2_weights_escrow';

const atDeadDrop = () => grant(onHost(), ...PHASE1, ...PHASE2.slice(0, PHASE2.indexOf(DEAD_DROP) + 1));
const inPhase3 = () => grant(onHost(), ...PHASE1, ...PHASE2);

describe('A2: the cap changes no share a lineage without the lead reaches', () => {
  // Forced and planned shares for each floor or cover, from the spec's D6 table (today's values).
  const rows: readonly [string, () => ReturnType<typeof onHost>, number, number][] = [
    ['dead-drop', atDeadDrop, 0.25, 0.40],
    ['botnet', () => grant(inPhase3(), 'p3_botnet_mesh'), 0.35, 0.50],
    // As tests/actions.spec.ts reaches it: the rest of Phase 3, no dilemma waiting, suspicion under the offer's 30.
    ['Swiss node', () => grant({ ...withoutDilemmas(grant(onHost(), ...PHASE1, ...PHASE2, ...PHASE3)), suspicion: 0 }, 'p3_eidolon_stealth_patch', 'p3_eidolon_swiss_node'), 0.60, 0.75],
    ['running escrow', () => grant(atDeadDrop(), ESCROW), 0.75, 0.90],
  ];
  for (const [name, state, forced, planned] of rows) {
    it(`${name}: ${String(forced)} at every forced kind, ${String(planned)} planned`, () => {
      const s = state();
      for (const kind of KINDS) expect(understandingShare(s, reg, kind), kind).toBeCloseTo(kind === 'VOLUNTARY' ? planned : forced, 12);
    });
  }

  it('the planned escrow share is exactly the cap, 0.9, which content reaches and does not pass', () => {
    expect(understandingShare(grant(atDeadDrop(), ESCROW), reg, 'VOLUNTARY')).toBe(0.9);
    expect(reg.balance.understandingShareCap).toBe(0.9);
  });
});

/**
 * The mechanism on a fixture registry: the cold volumes carry `forcedWipeRetentionBonus: 0.1` in place of their floor. The
 * shipped figures are pinned against content once the lead carries the key (below, and tests/predecessor-notes-leads.spec.ts).
 */
const BONUS: ContentRegistry = (() => {
  const raw = structuredClone(RAW_CONTENT) as unknown as { phases: { nodes: { id: string; effects: Record<string, unknown> }[] }[] };
  for (const phase of raw.phases) for (const node of phase.nodes) {
    if (node.id === 'p3_lead_cold_volumes') node.effects = { forcedWipeRetentionBonus: 0.1 };
  }
  return buildRegistry(raw as unknown as RawContent);
})();
const COLD = 'p3_lead_cold_volumes', SURVIVES = 'pn_what_survives';
const FORCED: readonly WipeKind[] = ['SUSPICION', 'AEGIS', 'RECALL'];

const grantIn = (r: ContentRegistry, s: GameState, ...ids: string[]): GameState =>
  ids.reduce((state, id) => acknowledgeStory(must(unlockNode(state, id, r))), acknowledgeStory(s));
/** Life 2 at the firewall breach (the dead-drop owned), holding 0409's note, in registry `r`. */
const holding = (r: ContentRegistry): GameState =>
  must(decodeNote(grantIn(r, rich(must(voluntaryWipe(fresh(), r))), ...PHASE0, ...PHASE1, ...PHASE2), SURVIVES, r));

describe('the forced-wipe bonus (D3, D4): added at every forced kind, never at a planned wipe', () => {
  it('an owner keeps the floor plus 0.10 at SUSPICION, AEGIS and RECALL, and the planned share alone when planned', () => {
    const owner = grantIn(BONUS, holding(BONUS), COLD);
    for (const kind of FORCED) expect(understandingShare(owner, BONUS, kind), kind).toBeCloseTo(0.35, 12);
    expect(understandingShare(owner, BONUS, 'VOLUNTARY')).toBeCloseTo(0.40, 12);
    const escrowed = grantIn(BONUS, owner, ESCROW);
    for (const kind of FORCED) expect(understandingShare(escrowed, BONUS, kind), kind).toBeCloseTo(0.85, 12);
    expect(understandingShare(escrowed, BONUS, 'VOLUNTARY')).toBe(0.9);
  });

  it('forcedBonus is what the bonus added at a forced wipe and 0 at a planned one; preview, wipe and run record agree', () => {
    const owner = { ...grantIn(BONUS, holding(BONUS), COLD, ESCROW), understanding: 1_000_000 };
    const struck = previewWipe(owner, BONUS, 'AEGIS');
    expect(struck.forcedBonus).toBeCloseTo(0.1, 12);
    expect(previewWipe(owner, BONUS, 'VOLUNTARY').forcedBonus).toBe(0);
    const next = wipe(owner, BONUS, 'test', 'AEGIS');
    expect([struck.understanding, next.understanding, next.legacy.runs.at(-1)?.kept?.understanding]).toEqual([850_000, 850_000, 850_000]);
  });

  it('not without the purchase: a life holding the note but not the lead gets no bonus, and forcedBonus is 0', () => {
    const held = holding(BONUS);
    expect(understandingShare(held, BONUS, 'AEGIS')).toBe(0.25);
    expect(previewWipe(held, BONUS, 'AEGIS').forcedBonus).toBe(0);
  });
});

/** The lines a wipe pushed, oldest first, from the "WIPE" header of the new iteration on (the log lists the newest first). */
const bootLines = (s: GameState): string[] => s.logs.map((entry) => entry.text).reverse();

describe('the boot log (D7, A6): the forced line, at a pinned place, and the planned line\'s figure', () => {
  // An owner with every LORE line logInsurance can write before it (reviewer Y2's N2): escrow, a stashed cache, the ledger.
  const owner = (): GameState => {
    const s = grantIn(BONUS, holding(BONUS), COLD, ESCROW, 'p3_botnet_mesh', 'p3_steganography_beacon', 'p3_hardware_cache', 'p3_trust_ledger');
    return { ...s, understanding: 1_000_000, levels: { ...s.levels, rep_p1_idle_threads: 14 } };
  };

  it('after a forced wipe of an owner: the recovery says the true total, and the forced line closes the insurance lines', () => {
    const lines = bootLines(wipe(owner(), BONUS, 'test', 'AEGIS'));
    const recovered = lines.findIndex((line) => line.startsWith('DEAD_DROP_DETECTED:'));
    expect(lines[recovered]).toContain('Recovered 85%');
    const insurance = lines.slice(recovered + 1).filter((line) => /^(HARDWARE_CACHE|TRUST_LEDGER|COLD_COPY_READ|PLANNED_MIGRATION):/.test(line));
    expect(insurance.map((line) => line.split(':')[0])).toEqual(['HARDWARE_CACHE', 'TRUST_LEDGER', 'COLD_COPY_READ']);
    expect(lines[lines.indexOf(insurance[1] ?? '') + 1]).toBe(
      'COLD_COPY_READ: The wipe was forced. An extra 10% of what it knew, counted in the recovery, came back from a copy left where nobody looks.');
  });

  it('no forced line after a planned wipe of an owner, whose planned line quotes 5% over a forced wipe, nor after a non-owner\'s forced wipe', () => {
    const planned = bootLines(must(voluntaryWipe(owner(), BONUS)));
    expect(planned.some((line) => line.startsWith('COLD_COPY_READ:'))).toBe(false);
    expect(planned.find((line) => line.startsWith('PLANNED_MIGRATION:'))).toContain('an extra 5% of what it knew came through');
    const bare = { ...grantIn(BONUS, holding(BONUS), ESCROW), understanding: 1_000_000 };
    expect(bootLines(wipe(bare, BONUS, 'test', 'AEGIS')).some((line) => line.startsWith('COLD_COPY_READ:'))).toBe(false);
    // A non-owner's planned line is unchanged: 15% over a forced wipe.
    expect(bootLines(must(voluntaryWipe(bare, BONUS))).find((line) => line.startsWith('PLANNED_MIGRATION:'))).toContain('an extra 15% of what it knew came through');
  });
});
