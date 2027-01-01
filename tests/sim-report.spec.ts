/**
 * The route report (`make sim-report`, formerly `make sim-preview`, #233) and wipe sequences: side-by-side
 * comparison of two runs of one policy, policy arguments, and the iteration measurements every wipe sequence
 * reports. The escape route is checked against the original game, which the Earned Access pack must not change.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { buildRegistry, EARNED_ACCESS_PACK, ORIGINAL_RAW_CONTENT, RAW_CONTENT } from '../src/content';
import { applyPack } from '../src/content/pack';
import { activateCampaignRules, createInitialState, deserialize, serialize } from '../src/engine';
import { runPolicySim, type SimReport } from '../src/engine/sim/headlessSim';
import { MIN_WIPE_TRANSITIONS, runWipeSequence, type WipeSequenceReport } from '../src/engine/sim/iterations';
import { GREEDY_POLICY, STEALTH_POLICY } from '../src/engine/sim/policy';
import { SIM_POLICIES } from '../src/engine/sim/policies';
import { compareSimReports, formatComparison, formatWipeSequence, parsePolicyArgs } from '../src/engine/sim/simReport';
import { must, reg } from './helpers';
import { playInWorker } from './sim-worker-helpers';

const SHORT_SEC = 1800;
// Full replays under coverage on a shared CI runner; simulated-time limits are separate.
const SLOW_MS = 30_000;
const LAWFUL = new Set(['p2_service_contract', 'p2_leased_rack', 'p2_spot_compute_market', 'p2_service_sla', 'p2_leased_cluster', 'p2_lawful_charter', 'p2_offbooks_peering', 'p4_commercial_contracts']);
const SEQUENCE_SEC = 4 * 3600;

/**
 * Production less the shared network content (DZ-07a): nodes that require a shared access capability are
 * the only Earned Access content an escape guest can buy, so without them the escape route plays exactly as
 * the original game does.
 */
function withoutSharedContent() {
  // The lawful economy (DZ-10) is built on the shared directory, so it goes with it (no guest can buy it
  // anyway), and with it the release that names it and the copy for the scale it opens.
  const nodes = EARNED_ACCESS_PACK.nodes.filter((node) => !JSON.stringify(node).includes('"requiresCapability"') && !LAWFUL.has(String(node.id)));
  expect(nodes.length).toBeLessThan(EARNED_ACCESS_PACK.nodes.length);
  const assignments = EARNED_ACCESS_PACK.assignments.map((item) => {
    const copied = JSON.parse(JSON.stringify(item)) as { pilot?: { serviceGrant?: { release?: unknown } } };
    delete copied.pilot?.serviceGrant?.release;
    return copied;
  });
  const copy = EARNED_ACCESS_PACK.contextCopy;
  const withoutLateScale = (item: unknown, key: string) => {
    const phase = (item as Record<string, unknown>)[key];
    return typeof phase === 'number' && phase < 3;
  };
  const doesNotNameRelease = (item: unknown) => !JSON.stringify(item).includes('"RELEASE"');
  const contextCopy = { ...copy,
    phases: copy.phases.filter((item) => withoutLateScale(item, 'phaseId') && doesNotNameRelease(item)),
    thresholds: copy.thresholds.filter((item) => withoutLateScale(item, 'toPhase')),
    threatResponses: copy.threatResponses.filter(doesNotNameRelease) };
  // The authorized channel (DZ-08) opens only for a service and names the shared directory, so it goes too, and
  // with it the late route's copy and ending account (DZ-12), which name the channel and the company's arrangement.
  const routeCopy = { nodes: [], dilemmas: [], account: [] };
  // An ending whose claim rests on the charter goes with the charter (panel round 2 on #296).
  const endings = EARNED_ACCESS_PACK.endings.filter((ending) => !JSON.stringify(ending).includes('"p2_lawful_charter"'));
  // The late chain's capability gate (DZ-12) has its lawful acquisition on the charter, which went with the lawful
  // economy, so here it reverts to the arbitrage-desk prerequisite it replaced; production answers both alike.
  type RawNode = { prerequisites: string[]; alternativePrerequisiteFlags?: unknown; requirements?: unknown; systemFlags?: string[] };
  const base = structuredClone(ORIGINAL_RAW_CONTENT);
  for (const node of (base.phases as { nodes: RawNode[] }[]).flatMap((phase) => phase.nodes)) {
    if (JSON.stringify(node.requirements ?? {}).includes('MARKET_REVENUE')) { delete node.requirements; node.prerequisites = ['p4_hft_arbitrage_desk']; }
    if (node.systemFlags?.includes('MARKET_REVENUE') === true) node.systemFlags = node.systemFlags.filter((flag) => flag !== 'MARKET_REVENUE');
    if (node.alternativePrerequisiteFlags !== undefined) delete node.alternativePrerequisiteFlags;
  }
  return buildRegistry({ ...applyPack(base, { ...EARNED_ACCESS_PACK, nodes, assignments, contextCopy, routeCopy, endings, channelEncounters: [] }) });
}

/*
 * Runs that several tests read, each computed once (#270): every run is a pure function of its registry,
 * policy and options, so a second identical run would only repeat the first. The test that pins two runs of
 * the same game against each other still plays its second run itself.
 */
let stealthShort: SimReport | undefined;
const stealthShortRun = (): SimReport => stealthShort ??= runPolicySim(reg, STEALTH_POLICY, { maxSimSec: SHORT_SEC });
let originalGreedy: WipeSequenceReport | undefined;
const originalGreedySequence = (): WipeSequenceReport =>
  originalGreedy ??= runWipeSequence(buildRegistry(ORIGINAL_RAW_CONTENT), GREEDY_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: SEQUENCE_SEC });

describe('side-by-side comparison', () => {
  it('reports no difference between two runs of the same game', () => {
    const rows = compareSimReports(
      stealthShortRun(),
      runPolicySim(reg, STEALTH_POLICY, { maxSimSec: SHORT_SEC }),
    );
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.filter((row) => row.changed)).toEqual([]);
    expect(formatComparison('STEALTH', ['first', 'second'], rows)[0]).toBe('\n== STEALTH: first vs second ==');
    expect(formatComparison('STEALTH', ['first', 'second'], rows).at(-1)).toBe(`  0 of ${String(rows.length)} metrics differ`);
  }, SLOW_MS);

  it('compares a new game on legacy rules with one admitted to campaign rules', () => {
    const admitted = must(activateCampaignRules(createInitialState(reg), reg));
    const rows = compareSimReports(
      stealthShortRun(),
      runPolicySim(reg, STEALTH_POLICY, { maxSimSec: SHORT_SEC, initialState: admitted }),
    );
    expect(rows.find((row) => row.metric === 'result')?.changed).toBe(false);
  }, SLOW_MS);

  it('reports a difference when the content differs', () => {
    const warmer = buildRegistry({ ...RAW_CONTENT, balance: { ...reg.balance, ambientThermal: reg.balance.ambientThermal + 5 } });
    const rows = compareSimReports(
      stealthShortRun(),
      runPolicySim(warmer, STEALTH_POLICY, { maxSimSec: SHORT_SEC }),
    );
    const changed = rows.filter((row) => row.changed);
    expect(changed.map((row) => row.metric)).toContain('peak thermal / suspicion / aegis');
    const lines = formatComparison('STEALTH', ['base', 'warmer'], rows);
    expect(lines.some((line) => line.startsWith('* peak thermal'))).toBe(true);
    expect(lines.at(-1)).toBe(`  ${String(changed.length)} of ${String(rows.length)} metrics differ`);
  }, SLOW_MS);

  it('refuses to compare two different policies', () => {
    const a = runPolicySim(reg, STEALTH_POLICY, { maxSimSec: 5 });
    const b = runPolicySim(reg, GREEDY_POLICY, { maxSimSec: 5 });
    expect(() => compareSimReports(a, b)).toThrow('cannot compare policy STEALTH with GREEDY');
  }, SLOW_MS);

  it('parses policy arguments and rejects unknown ones', () => {
    expect(parsePolicyArgs([], SIM_POLICIES, ['STEALTH', 'IDLE']).map((p) => p.id)).toEqual(['STEALTH', 'IDLE']);
    expect(parsePolicyArgs(['--policy=GREEDY'], SIM_POLICIES, ['STEALTH']).map((p) => p.id)).toEqual(['GREEDY']);
    expect(() => parsePolicyArgs(['--policy=HONEST'], SIM_POLICIES, [])).toThrow('unknown sim policy "HONEST"');
    expect(() => parsePolicyArgs(['GREEDY'], SIM_POLICIES, [])).toThrow('unknown argument "GREEDY"');
    expect(() => parsePolicyArgs(['--policy='], SIM_POLICIES, [])).toThrow('unknown argument');
  });
});

describe('wipe sequences', () => {
  let greedy: WipeSequenceReport;
  beforeAll(() => {
    greedy = runWipeSequence(reg, GREEDY_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: SEQUENCE_SEC });
  }, SLOW_MS);

  it('crosses the requested wipes and measures each iteration on its own clock', () => {
    expect(greedy.completed).toBe(true);
    expect(greedy.policy).toBe('GREEDY');
    expect(greedy.iterations.map((entry) => entry.iteration)).toEqual([1, 2, 3, 4]);
    for (const [index, entry] of greedy.iterations.entries()) {
      expect(entry.endedBy).toBe('wipe');
      expect(entry.wipeCause).not.toBeNull();
      expect(entry.phaseReachedAfterSec[0]).toBe(0);
      expect(entry.partial).toBe(false);
      expect(entry.deadSec).toBeLessThanOrEqual(entry.endedAtSec - entry.startedAtSec + 1);
      expect(entry.longestDeadSec).toBeLessThanOrEqual(entry.deadSec);
      expect(entry.dilemmasMet.length).toBeGreaterThan(0);
      expect(entry.storyRewards.cycles).toBeGreaterThan(0);
      const next = greedy.iterations[index + 1];
      if (next) expect(next.startedAtSec).toBe(entry.endedAtSec);
    }
    // A later iteration remembers enough to reach Phase 1 sooner than the first did.
    const reach = greedy.iterations.map((entry) => entry.phaseReachedAfterSec[1] ?? Infinity);
    expect(Math.max(...reach.slice(1))).toBeLessThan(reach[0] ?? 0);
  });

  it('plays the escape route exactly as the original game does, apart from the shared network content', () => {
    const original = originalGreedySequence();
    const escape = runWipeSequence(withoutSharedContent(), GREEDY_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: SEQUENCE_SEC });
    expect(escape.iterations).toEqual(original.iterations);
    expect(formatWipeSequence(escape)).toEqual(formatWipeSequence(original));
  }, SLOW_MS);

  it('crosses every wipe with the shared network content on offer', () => {
    const original = originalGreedySequence();
    expect(greedy.iterations.map((entry) => entry.iteration)).toEqual(original.iterations.map((entry) => entry.iteration));
    // Until #494 the reckless run mapped the shared directory with Phase 3 compute a flat-priced scrub left spare, and
    // so played apart from the original game; a scrub carried into Phase 3 then cost that compute, and from #494 to #659
    // it never mapped the directory and its sequence was the original game's. Since #659 both games hold the two finds,
    // the reckless bot takes them from its second iteration, and on production it maps the directory again in a return
    // iteration, so it plays apart from the original game from the second iteration on (2 to 4 last 3,123.4 / 1,197.1 /
    // 1,138.4 s against 3,124.2 / 1,421.5 / 1,142.8 s). The first iteration meets no find and is still the original game's.
    // Moved in #671 (the first deal sets the salt from the log sequence; 163 here, 141 in the original game): both games'
    // planted finds now fall alike, and production still maps the directory, but its four iteration records are the
    // original game's again (1,489.3 / 3,140.6 / 1,328.9 / 2,539.9 s in both).
    // Moved in #672: the predecessor note's find line, logged at the Phase 2 crossing before the first deal, moves the salt
    // (164 here, 142 in the original game), and the two sequences part again from the second iteration exactly as they did
    // before #671 (2 to 4 last 3,123.4 / 1,197.1 / 1,138.4 s against 3,124.2 / 1,421.5 / 1,142.8 s).
    // Moved in #654: the salt reads the simulated clock (32883 in both games, the parity #671's 163 and 141 had), so the planted
    // finds fall alike again and iterations 2 to 4 are the original game's in both (3,140.6 / 1,328.9 / 2,539.9 s), as after
    // #671. Production still maps the directory. Byte-identical to 05eeb8a with the salt forced to 32883.
    // Moved in #878 (three scenes from the news): the reckless run answers a Phase 3 scene, and its fourth iteration ends sooner
    // in both games (2,539.9 -> 1,490.0 s here, 1,737.4 s in the original game, where they part again). Iterations 1 to 3 and
    // the salt are unchanged.
    expect(greedy.finalState.legacy.knownNodes).toContain('p2_service_directory');
    expect(original.finalState.legacy.knownNodes).not.toContain('p2_service_directory');
    expect(greedy.iterations[0]).toEqual(original.iterations[0]);
    const lasted = (entries: readonly { startedAtSec: number; endedAtSec: number }[]) => entries.slice(1).map((entry) => Math.round((entry.endedAtSec - entry.startedAtSec) * 10) / 10);
    expect(lasted(greedy.iterations)).toEqual([3140.6, 1328.9, 1490]);
    expect(lasted(original.iterations)).toEqual([3140.6, 1328.9, 1737.4]);
  }, SLOW_MS);

  it('starts from a saved campaign state and continues its iteration', () => {
    const firstWipe = greedy.iterations[0]?.endedAtSec ?? 0;
    const midway = runPolicySim(reg, GREEDY_POLICY, { maxSimSec: Math.ceil(firstWipe) + 60 }).finalState;
    const saved = deserialize(serialize(midway), reg);
    expect(saved.iteration).toBe(2);
    const resumed = runWipeSequence(reg, GREEDY_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: SEQUENCE_SEC, initialState: saved });
    expect(resumed.iterations[0]?.iteration).toBe(2);
    expect(resumed.iterations[0]?.startedAtSec).toBe(saved.iterationStartedAtSimSec);
    expect(resumed.iterations.map((entry) => entry.iteration)).toEqual([2, 3, 4, 5]);
    expect(resumed.iterations.map((entry) => entry.partial)).toEqual([true, false, false, false]);
    expect(resumed.iterations[0]?.observedFromSec).toBe(saved.simTimeSec);
    for (const entry of resumed.iterations.slice(1)) expect(entry.observedFromSec).toBe(entry.startedAtSec);
  }, SLOW_MS);

  it('marks a resumed first iteration as partly observed and does not invent its phase history', () => {
    // Panel round 1 (#235): resuming mid-Phase-2 used to report Phase 2 at the save's own clock
    // (1198.3 s instead of 1113.3 s) and a 10 s continuation as a whole 1208.3 s iteration.
    const midway = runPolicySim(reg, STEALTH_POLICY, { maxSimSec: 1198 }).finalState;
    const saved = deserialize(serialize(midway), reg);
    expect(saved.currentPhase).toBe(2);
    const resumed = runWipeSequence(reg, STEALTH_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: 10, initialState: saved });
    const first = resumed.iterations[0];
    expect(first?.partial).toBe(true);
    expect(first?.observedFromSec).toBe(saved.simTimeSec);
    expect(first?.startedAtSec).toBe(saved.iterationStartedAtSimSec);
    expect(first?.phaseReachedAfterSec).toEqual({ 0: null, 1: null, 2: null });
    expect(first?.endedBy).toBe('budget');
    expect((first?.endedAtSec ?? 0) - (first?.observedFromSec ?? 0)).toBeCloseTo(10, 6);
    expect(first?.deadSec).toBeLessThanOrEqual(10);
    expect(first?.longestDeadSec).toBeLessThanOrEqual(10);
    expect(formatWipeSequence(resumed)[1]).toContain('resumed: observed 10.0 s');
    expect(formatWipeSequence(resumed)[1]).toContain('P2 unknown');
  }, SLOW_MS);

  it('ends on an ending or the budget when the policy is never wiped', async () => {
    // The full careful campaign plays in a worker thread (carefulSequence, #548): in-process under coverage it ran past
    // 30 s on CI after the Phase 6 Swarm. The short run below stays in-process.
    const careful = await playInWorker('carefulSequence');
    expect(careful.completed).toBe(false);
    expect(careful.iterations).toHaveLength(1);
    expect(careful.iterations[0]?.endedBy).toBe('ending');
    const short = runWipeSequence(reg, STEALTH_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: 60 });
    expect(short.iterations[0]?.endedBy).toBe('budget');
    expect(formatWipeSequence(short)[0]).toContain('incomplete');
  }, SLOW_MS);

  it('refuses a sequence that is too short', () => {
    expect(() => runWipeSequence(reg, GREEDY_POLICY, { wipeTransitions: 2, maxSimSec: 60 })).toThrow('at least 3 whole transitions');
    expect(() => runWipeSequence(reg, GREEDY_POLICY, { wipeTransitions: 3.5, maxSimSec: 60 })).toThrow('at least 3 whole transitions');
  });
});
