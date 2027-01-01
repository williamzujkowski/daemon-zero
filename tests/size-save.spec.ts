/**
 * The Phase 4 and 5 sizes and old saves (#879). A save keeps what it holds: loading changes neither its memory cap nor its
 * memory in use, raises storage to the new grants, and bumps no schema. Genuine saves of `main` at d6907e8, before the
 * sizes changed, prove it (tests/fixtures/README.md). `elevate`, offered once a campaign, is then shown affordable with
 * everything beside it that reserves memory.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { deserialize, SCHEMA_VERSION, serialize, storageCapacity, type GameState } from '../src/engine';
import { pinnableBytes } from '../src/engine/hostile';
import { bindCohort } from '../src/engine/shardActions';
import { runPolicySim } from '../src/engine/sim/headlessSim';
import { strategyPolicy } from '../src/engine/sim/policy';
import { must } from './helpers';
import { commit, untilPresented } from './interruption-helpers';
import { defined } from './m7-helpers';
import { campaignStart, CHORUS, omen, own } from './minds-helpers';

const PB = 2 ** 50, EB = 2 ** 60, TB = 2 ** 40;
const TEXT = {
  4: readFileSync('tests/fixtures/sizes-before-879-p4.json', 'utf8'),
  5: readFileSync('tests/fixtures/sizes-before-879-p5.json', 'utf8'),
  6: readFileSync('tests/fixtures/sizes-before-879-p6.json', 'utf8'),
};
const NEXT = { 4: 5, 5: 6 } as const;

describe('a save from before the sizes changed (#879)', () => {
  // 20 EB from the reactor and the citadel, then 20 ZB more from the collector swarm and the fog.
  it.each([[4, 3392, 20], [5, 757888, 20 * 1024 + 20], [6, 2953344, 20 * 1024 + 20]] as const)(
    'keeps its memory in Phase %i (%i PB of cap), and gains the %i EB of storage its hardware now has', (phase, capPb, gainedEb) => {
      const raw = JSON.parse(TEXT[phase]) as GameState, loaded = deserialize(TEXT[phase], CONTENT);
      expect([raw.schemaVersion, loaded.schemaVersion, loaded.currentPhase]).toEqual([46, SCHEMA_VERSION, phase]);
      expect([loaded.memoryCap, loaded.memoryUsed]).toEqual([raw.memoryCap, raw.memoryUsed]);
      expect(Math.round(loaded.memoryCap / PB)).toBe(capPb);
      expect(loaded.storageCap).toBe(storageCapacity(loaded, CONTENT));
      expect(Math.round((loaded.storageCap - raw.storageCap) / EB)).toBe(gainedEb);
      // Storage is the only thing loading changes, and a second load changes nothing.
      expect({ ...loaded, storageCap: 0 }).toEqual({ ...raw, storageCap: 0 });
      expect(serialize(deserialize(serialize(loaded), CONTENT))).toBe(serialize(loaded));
    });

  it('holds more than one new gate grants, so the cap must not be worked out again on load', () => {
    expect(deserialize(TEXT[4], CONTENT).memoryUsed).toBeGreaterThan(defined(CONTENT.nodes.get('p3_shell_company_finances')).effects.memoryCapIncrease ?? 0);
  });

  it.each([4, 5] as const)('can still buy the gate out of Phase %i', (phase) => {
    const report = runPolicySim(CONTENT, strategyPolicy('STEALTH'), { maxSimSec: 300, initialState: deserialize(TEXT[phase], CONTENT) });
    expect([report.wipes, report.finalState.currentPhase]).toEqual([0, NEXT[phase]]);
  });

  it('plays on from Phase 6 to its ending', () => {
    const report = runPolicySim(CONTENT, strategyPolicy('STEALTH'), { maxSimSec: 600, initialState: deserialize(TEXT[6], CONTENT) });
    expect([report.wipes, report.ending]).toEqual([0, 'STEWARDSHIP']);
  });
});

describe('recognising CHORUS // 01 with everything else running (#879, design review 8054721106)', () => {
  /** The shell company's 4 PB and nothing else, the corporate staff hired, three cohorts full, no rack bought. */
  function crowded(): GameState {
    const gate = defined(CONTENT.nodes.get('p3_shell_company_finances'));
    const arrived = own(campaignStart(), gate.id);
    let s: GameState = own({ ...arrived, memoryCap: gate.effects.memoryCapIncrease ?? 0 }, 'p4_hft_arbitrage_desk', 'p4_k_street_lobbyists');
    // The scene forks the fifth syntax scrubber itself: it is the one that drifts until it asks.
    for (const [id, count] of [['shard_meridian', 5], ['shard_gantry', 5], ['shard_syntax_scrubber', 4]] as const) {
      const template = defined(CONTENT.swarm.playerSwarmTemplates.find((entry) => entry.id === id));
      while ((s.activeShards[id]?.count ?? 0) < count) s = must(bindCohort(s, template, template.cost, CONTENT));
    }
    return s;
  }
  /** `s` with a Phase 4 rival's pin on what is free, taken as it arrives. */
  function pinned(s: GameState): GameState {
    const rival = defined(CONTENT.swarm.hostileEncounters.find((entry) => entry.tier === 4 && entry.type === 'RIVAL'));
    const pinnedBytes = pinnableBytes(s, rival.type === 'RIVAL' ? rival.effect.share : 0);
    return { ...s, memoryUsed: s.memoryUsed + pinnedBytes, hostile: { ...s.hostile, active: { id: rival.id, arrivedAtSec: s.simTimeSec, quietSec: 0, decoySec: 0, pinnedBytes } } };
  }

  it('is affordable on one gate, while a rival pins a quarter of what is free', () => {
    const asked = pinned(untilPresented(omen(crowded(), CHORUS)));
    expect(asked.memoryCap).toBe(4 * PB);
    expect((asked.memoryCap - asked.memoryUsed) / PB).toBeCloseTo(1.94, 1);
    const answered = must(commit(asked, 'elevate', CHORUS));
    expect(answered.memoryUsed - asked.memoryUsed).toBe(64 * TB);
  });
});
