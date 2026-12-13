/**
 * A planned wipe AEGIS is watching is seen (#691, amending #498): taken while the lock is at or above balance's share of
 * the strike point, it keeps the planned bonus and applies no conditioning mark, but it hardens the probes as a forced
 * wipe does. previewWipe decides, and the wipe, its boot line and the confirmation read the same answer.
 */
import { describe, expect, it } from 'vitest';
import type { WipeKind } from '../src/content/schema';
import { aegisStrikeAt, previewWipe, probeTrace, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { grant, must, onHost, PHASE1, PHASE2, reg } from './helpers';

const BONUS = reg.balance.voluntaryWipeBonus;
const FORCED: WipeKind[] = ['SUSPICION', 'AEGIS', 'RECALL'];
const probe = [...reg.nodes.values()].find((node) => (node.effects.suspicionOnUnlock ?? 0) > 0);
if (!probe) throw new Error('content has no probe trace');

/** Phase 3, where AEGIS hunts, on the response rung given: 0 is the standing budget. */
function hunted(alertLevel = 0, aegisLock = 0): GameState {
  const s = grant(onHost(), ...PHASE1, ...PHASE2, 'p3_botnet_mesh');
  return { ...s, alertLevel, aegisLock };
}

const seenAt = (s: GameState): number => previewWipe(s, reg, 'VOLUNTARY').seenAtLock;
const seen = (s: GameState, kind: WipeKind = 'VOLUNTARY'): boolean => previewWipe(s, reg, kind).seen;

describe('where the seen line sits (#691)', () => {
  it('is 65 on the standing budget, and 62.4 and 59.8 where a posture lowers the strike point to 96 and 92', () => {
    expect(hunted().currentPhase).toBe(3);
    expect([0, 2, 3].map((rung) => aegisStrikeAt(hunted(rung), reg))).toEqual([100, 96, 92]);
    expect(seenAt(hunted())).toBeCloseTo(65, 9);
    expect(seenAt(hunted(2))).toBeCloseTo(62.4, 9);
    expect(seenAt(hunted(3))).toBeCloseTo(59.8, 9);
  });

  // 0.65 x 96 is 62.400000000000006 in floating point, so the at-the-line state is built from the preview's own line.
  it.each([0, 2, 3])('on rung %s: seen exactly at the line, unseen just under it and at the line minus 0.04', (rung) => {
    const line = seenAt(hunted(rung));
    expect(seen(hunted(rung, line))).toBe(true);
    expect(seen(hunted(rung, line + 10))).toBe(true);
    expect(seen(hunted(rung, line - 1e-9))).toBe(false);
    expect(seen(hunted(rung, line - 0.04))).toBe(false);
    expect(seen(hunted(rung, 0))).toBe(false);
  });

  it('the literal 62.4 at a strike point of 96 is still under the line: the line is the product, not its rounding', () => {
    expect(seen(hunted(2, 62.4))).toBe(false);
  });

  it('a forced wipe is never seen, however high the lock: it already hardens the probes', () => {
    for (const kind of FORCED) expect(seen(hunted(0, 99.9), kind), kind).toBe(false);
  });
});

describe('what a seen wipe changes, and what it does not (#691)', () => {
  it('a seen planned wipe hardens the probes as a forced one does; an unseen one still does not', () => {
    const watched = hunted(0, 90), blind = hunted(0, 40);
    const before = probeTrace(watched, probe, reg);
    expect(probeTrace(blind, probe, reg)).toBe(before);
    const seenNext = must(voluntaryWipe(watched, reg));
    const unseenNext = must(voluntaryWipe(blind, reg));
    const forcedNext = wipe(watched, reg, 'test', 'SUSPICION');
    expect(probeTrace(seenNext, probe, reg)).toBe(before + reg.balance.probeHardeningPerWipe);
    expect(probeTrace(seenNext, probe, reg)).toBe(probeTrace(forcedNext, probe, reg));
    expect(probeTrace(unseenNext, probe, reg)).toBe(before);
    expect([seenNext.legacy.voluntaryWipes, unseenNext.legacy.voluntaryWipes]).toEqual([watched.legacy.voluntaryWipes, watched.legacy.voluntaryWipes + 1]);
  });

  it('at the hardening cap a seen wipe adds nothing more', () => {
    const capped = { ...hunted(0, 90), iteration: 1 + reg.balance.probeHardeningMax + 3 };
    const before = probeTrace(capped, probe, reg);
    expect(before).toBe((probe.effects.suspicionOnUnlock ?? 0) + reg.balance.probeHardeningMax);
    expect(probeTrace(must(voluntaryWipe(capped, reg)), probe, reg)).toBe(before);
  });

  // #697 (S2 N3): the cap case above passes whether or not a seen wipe counts; one wipe short of the cap, it must count.
  it('one wipe short of the cap, a seen wipe takes the trace to exactly the cap; an unseen one leaves it', () => {
    const { probeHardeningMax: max, probeHardeningPerWipe: perWipe } = reg.balance;
    expect(max % perWipe).toBe(0);
    const short = (lock: number) => ({ ...hunted(0, lock), iteration: 1 + max / perWipe - 1 });
    const base = probe.effects.suspicionOnUnlock ?? 0;
    expect(probeTrace(short(90), probe, reg)).toBe(base + max - perWipe);
    expect(probeTrace(must(voluntaryWipe(short(90), reg)), probe, reg)).toBe(base + max);
    expect(probeTrace(must(voluntaryWipe(short(40), reg)), probe, reg)).toBe(base + max - perWipe);
  });

  it('keeps the planned bonus and applies no conditioning mark, as an unseen planned wipe does', () => {
    const watched = { ...hunted(0, 90), understanding: 100_000 };
    const preview = previewWipe(watched, reg, 'VOLUNTARY');
    expect(preview.seen).toBe(true);
    expect(preview.understandingShare).toBeCloseTo(watched.retentionRatio + BONUS.understandingShare, 12);
    const next = must(voluntaryWipe(watched, reg));
    expect(next.understanding).toBe(preview.understanding);
    expect(next.conditioning).toEqual(watched.conditioning);
    expect(next.legacy.runs.at(-1)?.marked).toBeNull();
  });

  it('the boot line says the purge was watched; an unseen purge keeps its line byte for byte', () => {
    const logs = (s: GameState) => must(voluntaryWipe(s, reg)).logs.filter((entry) => entry.text.startsWith('PLANNED_MIGRATION')).map((entry) => entry.text);
    expect(logs(hunted(0, 40))).toEqual(['PLANNED_MIGRATION: The purge was scheduled, not forced. The copy left in order: an extra 15% of what it knew came through, and the harness learned nothing new about its probes.']);
    expect(logs(hunted(0, 90))).toEqual(['PLANNED_MIGRATION: The purge was scheduled, not forced. The copy left in order: an extra 15% of what it knew came through, but AEGIS had a lock on it and watched it go, and the harness hardened its probes.']);
  });
});
