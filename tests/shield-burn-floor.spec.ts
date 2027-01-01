/**
 * The Swiss node's retention floor ends when a strike burns it (#720, F-2 of #679; design spec revision 2, comment 7881874218,
 * approved in 7881904823 and 7881907654; maintainer decision 7881502240). The burn lowers the floor to what owned hardware
 * still implies when the burned shield set it, and load lowers only a floor that only a burned shield explains. States are
 * reached through public actions; funds, suspicion and Eidolon trust are stated inputs, labelled where they are set.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import {
  decodeNote, deserialize, exportSave, hardwareFloorHolds, importSave, keptAboveResidual, notesKeptAtWipe, ownedRetentionFloor,
  previewWipe, SCHEMA_VERSION, serialize, tick, toggleNode, understandingShare, unlockNode, voluntaryWipe, type GameState,
} from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { chartered, leased, released } from './lawful-helpers';
import { fresh, grant, must, onHost, PHASE0, PHASE1, PHASE2, PHASE3, remarkedAsProduction, rich, withoutDilemmas } from './helpers';

const reg = CONTENT;
const STEP = 1 / reg.balance.tickHz;
const SWISS = 'p3_eidolon_swiss_node', STEALTH = 'p3_eidolon_stealth_patch', BOTNET = 'p3_botnet_mesh', BEACON = 'p3_steganography_beacon';
const ONRAMP = 'p2_offbooks_peering', ESCROW = 'p2_weights_escrow', COLD = 'p3_lead_cold_volumes', DEAD_DROP = 'p2_deaddrop_firmware';
const CITADEL = 'p4_subterranean_citadel';

type RawNode = { id: string; systemFlags?: string[]; effects: Record<string, unknown> };
/** Shipped content with one node's effects edited: a labelled derived registry, integrity included (buildRegistry). */
function derived(edit: (node: RawNode) => void): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as unknown as { phases: { nodes: RawNode[] }[] };
  for (const phase of raw.phases) for (const node of phase.nodes) edit(node);
  return buildRegistry(raw as unknown as RawContent);
}
/** R-only: the botnet carries no floor, so on the on-ramp route the shield is the only source above the base. */
const R_ONLY = derived((node) => { if (node.id === BOTNET) delete node.effects.knowledgeRetentionRatio; });

const grantIn = (r: ContentRegistry, s: GameState, ...ids: string[]): GameState =>
  ids.reduce((state, id) => acknowledgeStory(must(unlockNode(state, id, r))), acknowledgeStory(s));
/** STATED INPUTS: suspicion 0 and Eidolon trust 90, under the offer's maxSuspicion 30 and over its minTrust 85. */
const offerOpen = (s: GameState): GameState => ({ ...s, suspicion: 0, trust: { ...s.trust, ai_eidolon: 90 } });
/** One tick at a full lock: AEGIS strikes. */
const strike = (s: GameState, r: ContentRegistry = reg): GameState => tick({ ...s, aegisLock: 100 }, STEP, r);
const recoveryLines = (s: GameState) => s.logs.filter((entry) => /^(DEAD_DROP_DETECTED|RETAINED_SHARE|RESIDUAL_PLATTER_SCAN): /.test(entry.text));

/** As tests/actions.spec.ts:221 reaches it: Phases 1 to 3 (dead-drop 0.25, botnet 0.35), then the Eidolon chain. */
const shielded = (): GameState =>
  grant({ ...withoutDilemmas(grant(onHost(), ...PHASE1, ...PHASE2, ...PHASE3)), suspicion: 0 }, STEALTH, SWISS);

/** STATED INPUT (funds): the released company funded, as tests/release-covert-onramp.spec.ts funds it. */
const funded = (s: GameState): GameState => ({
  ...s, cycles: 1e26, understanding: 1e9, capital: 1e13, memoryCap: s.memoryCap + 2 ** 60, storageCap: s.storageCap + 2 ** 60,
});
/**
 * The released company, funded: played once at file load and not inside a test, because the lawful chain takes seconds and
 * timed out a 5 s test on a slow runner (#869; TESTING.md, "A slow fixture is not built inside a 5 s test").
 */
const RELEASED_COMPANY: GameState = funded(released(chartered(leased())));
/** S-only (P1): the released on-ramp route (#557) to the Swiss node, with no dead-drop. Each call starts from its own copy. */
function sOnly(r: ContentRegistry): GameState {
  return grantIn(r, offerOpen(grantIn(r, structuredClone(RELEASED_COMPANY), ONRAMP, BOTNET, BEACON)), STEALTH, SWISS);
}

describe('the burn ends the floor the shield set (#720)', () => {
  it('on shipped content the floor falls from 0.6 to the botnet\'s 0.35, and both shares follow', () => {
    const s = shielded();
    expect(s.retentionRatio).toBe(0.6);
    expect(s.unlockedNodes).toEqual(expect.arrayContaining([DEAD_DROP, BOTNET, SWISS]));
    const struck = strike(s);
    expect(struck.iteration).toBe(1);
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(0.35);
    expect(ownedRetentionFloor(struck, reg)).toBe(0.35);
    expect(understandingShare(struck, reg, 'SUSPICION')).toBeCloseTo(0.35, 12);
    expect(understandingShare(struck, reg, 'VOLUNTARY')).toBeCloseTo(0.5, 12);
    expect(hardwareFloorHolds(struck, reg)).toBe(true);
    expect(keptAboveResidual(struck, reg)).toBe(true);
  });

  it('a suspended shield burns the same way', () => {
    const suspended = must(toggleNode(shielded(), SWISS, reg));
    expect(suspended.disabledNodes).toContain(SWISS);
    expect(suspended.retentionRatio).toBe(0.6);
    const struck = strike(suspended);
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.disabledNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(0.35);
    expect(understandingShare(struck, reg, 'VOLUNTARY')).toBeCloseTo(0.5, 12);
  });

  it('the next wipe on the dead-drop state prints one DEAD_DROP_DETECTED line at 35%', () => {
    const struck = strike(shielded());
    const share = previewWipe(struck, reg, 'AEGIS').understandingShare;
    const next = strike(struck);
    expect(next.iteration).toBe(2);
    expect(next.legacy.runs.at(-1)?.kept?.retentionRatio).toBe(share);
    expect(recoveryLines(next).map((entry) => entry.text.split(':')[0])).toEqual(['DEAD_DROP_DETECTED']);
    expect(recoveryLines(next)[0]?.text).toContain(' Recovered 35% ');
  });

  it('weights escrow running is unaffected: 0.75 forced, 0.90 planned', () => {
    const struck = strike(grant(shielded(), ESCROW));
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(0.35);
    expect(understandingShare(struck, reg, 'SUSPICION')).toBeCloseTo(0.75, 12);
    expect(understandingShare(struck, reg, 'VOLUNTARY')).toBe(0.9);
  });

  it('ckpt-0409\'s forced bonus rides on the lowered floor: 0.45 forced, and the wipe reports 10%', () => {
    // Life 2 holding 0409's note (as tests/insurance-forced-bonus.spec.ts reaches it), then Phase 3, the lead and the chain.
    const holding = must(decodeNote(grant(rich(must(voluntaryWipe(fresh(), reg))), ...PHASE0, ...PHASE1, ...PHASE2), 'pn_what_survives', reg));
    const s = grant({ ...withoutDilemmas(grant(holding, ...PHASE3)), suspicion: 0 }, COLD, STEALTH, SWISS);
    expect(s.retentionRatio).toBe(0.6);
    const struck = strike(s);
    expect(struck.retentionRatio).toBe(0.35);
    expect(understandingShare(struck, reg, 'AEGIS')).toBeCloseTo(0.45, 12);
    const next = strike(struck);
    expect(next.legacy.runs.at(-1)?.kept?.retentionRatio).toBeCloseTo(0.45, 12);
    expect(next.logs.filter((entry) => entry.text.startsWith('COLD_COPY_READ: ') && entry.text.includes(' extra 10% '))).toHaveLength(1);
  });

  it('a floor the shield did not set stays: a derived 0.7 on an owned non-shield node holds through the burn', () => {
    const NOT_SOURCE = 'p3_shell_company_finances';
    const r = derived((node) => { if (node.id === NOT_SOURCE) node.effects.knowledgeRetentionRatio = 0.7; });
    const late = withoutDilemmas(grantIn(r, onHost(), ...PHASE1, ...PHASE2, ...PHASE3));
    const s = grantIn(r, { ...late, suspicion: 0 }, STEALTH, SWISS);
    expect(s.unlockedNodes).toEqual(expect.arrayContaining([NOT_SOURCE, SWISS]));
    expect(s.retentionRatio).toBe(0.7);
    const struck = strike(s, r);
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(0.7);
  });
});

describe('the released on-ramp route without the dead-drop (S-only, #720)', () => {
  it('on R-only the shield is the only source: the floor falls to the base and nothing carries', () => {
    const s = sOnly(R_ONLY);
    expect(s.unlockedNodes).toEqual(expect.arrayContaining([BOTNET, SWISS]));
    expect(s.unlockedNodes).not.toContain(DEAD_DROP);
    expect(s.currentPhase).toBe(4);
    expect(s.retentionRatio).toBe(0.6);
    const struck = strike(s, R_ONLY);
    expect(struck.iteration).toBe(1);
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(R_ONLY.balance.baseRetentionRatio);
    expect(struck.retentionRatio).toBe(0.1);
    expect(hardwareFloorHolds(struck, R_ONLY)).toBe(false);
    expect(keptAboveResidual(struck, R_ONLY)).toBe(false);
    expect(notesKeptAtWipe(struck, R_ONLY)).toBe(false);
    const next = strike(struck, R_ONLY);
    expect(next.iteration).toBe(2);
    expect(recoveryLines(next).map((entry) => entry.text.split(':')[0])).toEqual(['RESIDUAL_PLATTER_SCAN']);
    expect(next.logs.some((entry) => entry.text.startsWith('NOTE_KEPT: '))).toBe(false);
    expect(next.legacy.runs.at(-1)?.kept?.retentionRatio).toBe(0.1);
  });

  it('on shipped content the botnet keeps 0.35, and the next wipe prints one RETAINED_SHARE line at 35%', () => {
    const struck = strike(sOnly(reg));
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(0.35);
    const preview = previewWipe(struck, reg, 'AEGIS');
    expect(preview.understandingShare).toBe(0.35);
    const next = strike(struck);
    expect(next.iteration).toBe(2);
    expect(next.legacy.runs.at(-1)?.kept?.retentionRatio).toBe(preview.understandingShare);
    expect(recoveryLines(next).map((entry) => entry.text.split(':')[0])).toEqual(['RETAINED_SHARE']);
    expect(recoveryLines(next)[0]?.text).toContain(' Recovered 35% ');
  });
});

describe('buying the node again restores its floor (#720, A-3)', () => {
  it('on the shielded state: 0.35 back to 0.6', () => {
    const struck = strike(shielded());
    expect(struck.retentionRatio).toBe(0.35);
    const rebought = must(unlockNode(offerOpen(struck), SWISS, reg));
    expect(rebought.retentionRatio).toBe(0.6);
  });

  it('on S-only and R-only: 0.1 back to 0.6', () => {
    const struck = strike(sOnly(R_ONLY), R_ONLY);
    expect(struck.retentionRatio).toBe(0.1);
    expect(must(unlockNode(offerOpen(struck), SWISS, R_ONLY)).retentionRatio).toBe(0.6);
  });
});

describe('the accepted legacy trade-off (#720, B-2: L-legacy)', () => {
  it('a pre-rebalance floor of 0.4, overwritten by the purchase, is not restored by the burn: 0.35', () => {
    // By design (spec revision 2, "Legacy floors"): purchase overwrote the legacy 0.4 with 0.6 and nothing saved records it.
    // The loss is at most 0.05 for any floor a shipped build wrote: the only pre-rebalance ratio below the Swiss node's 0.6
    // was 0.40 (BALANCE, "Retention before and after", the "Before" column); every older floor of 0.75 or more is kept.
    const loaded = deserialize(readFileSync('tests/fixtures/pre-scale-v15-p3.json', 'utf8'), reg);
    expect(loaded.retentionRatio).toBe(0.4);
    expect(loaded.currentPhase).toBe(3);
    // STATED INPUT (funds): rich, so the purchases are affordable.
    const chain = grant(rich(loaded), BOTNET, BEACON);
    const s = grant(offerOpen(chain), STEALTH, SWISS);
    expect(s.retentionRatio).toBe(0.6);
    const struck = strike(s);
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(0.35);
  });
});

/**
 * Every legacy fixture with a floor above its owned nodes (F6), and that floor. The preview-channel ones go through
 * remarkedAsProduction, as tests/obligation-upgrade.spec.ts does: production refuses a preview save (B-3).
 */
const LEGACY_FLOORS: readonly { file: string; floor: number; read: () => string }[] = [
  { file: 'pre-channel-v4', floor: 0.4, read: () => readFileSync('tests/fixtures/pre-channel-v4.json', 'utf8') },
  { file: 'pre-m7-v3', floor: 0.99, read: () => readFileSync('tests/fixtures/pre-m7-v3.json', 'utf8') },
  { file: 'pre-nh04a-active-v9', floor: 0.75, read: () => remarkedAsProduction(readFileSync('tests/fixtures/pre-nh04a-active-v9.json', 'utf8')) },
  { file: 'pre-nh04b-active-v9', floor: 0.75, read: () => remarkedAsProduction(readFileSync('tests/fixtures/pre-nh04b-active-v9.json', 'utf8')) },
  { file: 'pre-nh05-active-v11', floor: 1, read: () => remarkedAsProduction(readFileSync('tests/fixtures/pre-nh05-active-v11.json', 'utf8')) },
  { file: 'pre-release-ended-v14', floor: 1, read: () => readFileSync('tests/fixtures/pre-release-ended-v14.json', 'utf8') },
  { file: 'pre-scale-v15-p3', floor: 0.4, read: () => readFileSync('tests/fixtures/pre-scale-v15-p3.json', 'utf8') },
  { file: 'pre-scale-v15-p4', floor: 0.9, read: () => readFileSync('tests/fixtures/pre-scale-v15-p4.json', 'utf8') },
  { file: 'pre-scale-v15-p5', floor: 1, read: () => readFileSync('tests/fixtures/pre-scale-v15-p5.json', 'utf8') },
];

describe('load lowers only a floor a burned shield explains (#720, L3)', () => {
  it('a state burned in play, saved at 0.6 as an older build saved it, loads at the owned floor through both loaders', () => {
    const struck = strike(shielded());
    expect(struck.unlockedNodes).not.toContain(SWISS);
    const old = { ...struck, retentionRatio: 0.6 };
    const loaded = deserialize(serialize(old), reg);
    expect(loaded.retentionRatio).toBe(ownedRetentionFloor(struck, reg));
    expect(loaded.retentionRatio).toBe(0.35);
    const imported = importSave(exportSave(old), reg);
    expect(imported.retentionRatio).toBe(0.35);
    expect(serialize(deserialize(serialize(loaded), reg))).toBe(serialize(loaded));
    expect(serialize(importSave(exportSave(imported), reg))).toBe(serialize(imported));
  });

  // #850: only a shield's ratio explains a floor. The citadel carries 0.45 and is no shield, so a 0.45 floor with it unowned
  // is not a burn's leftover and loads unchanged; without the AEGIS_STRIKE_SHIELD check it would fall to 0.35.
  it('a 0.45 floor with the citadel unowned loads unchanged: only a shield\'s ratio explains a floor', () => {
    const citadel = reg.nodes.get(CITADEL);
    expect(citadel?.effects.knowledgeRetentionRatio).toBe(0.45);
    expect(citadel?.systemFlags).not.toContain('AEGIS_STRIKE_SHIELD');
    const struck = strike(shielded());
    expect(struck.unlockedNodes).not.toContain(CITADEL);
    expect(ownedRetentionFloor(struck, reg)).toBe(0.35);
    const saved = { ...struck, retentionRatio: 0.45 };
    expect(deserialize(serialize(saved), reg).retentionRatio).toBe(0.45);
    expect(importSave(exportSave(saved), reg).retentionRatio).toBe(0.45);
  });

  it.each(LEGACY_FLOORS)('$file keeps its saved floor of $floor through deserialize and importSave, stably', ({ floor, read }) => {
    const text = read();
    expect((JSON.parse(text) as { retentionRatio: number }).retentionRatio).toBe(floor);
    const loaded = deserialize(text, reg);
    expect(loaded.retentionRatio).toBe(floor);
    expect(loaded.retentionRatio).toBeGreaterThan(ownedRetentionFloor(loaded, reg));
    const imported = importSave(exportSave(loaded), reg);
    expect(imported.retentionRatio).toBe(floor);
    expect(serialize(deserialize(serialize(loaded), reg))).toBe(serialize(loaded));
    expect(serialize(importSave(exportSave(imported), reg))).toBe(serialize(imported));
  });
});

describe('not the source: a legacy floor above the shield (#720)', () => {
  it('pre-nh05-active-v11 (floor 1, the Swiss node owned): AEGIS scans in that state, and the strike leaves 1', () => {
    const loaded = deserialize(remarkedAsProduction(readFileSync('tests/fixtures/pre-nh05-active-v11.json', 'utf8')), reg);
    expect(loaded.unlockedNodes).toContain(SWISS);
    expect(loaded.retentionRatio).toBe(1);
    const struck = strike(loaded);
    expect(struck.rates.aegisScanPerSec).toBeGreaterThan(0);
    expect(struck.iteration).toBe(loaded.iteration);
    expect(struck.unlockedNodes).not.toContain(SWISS);
    expect(struck.retentionRatio).toBe(1);
  });
});

describe('no shape change (#720)', () => {
  it('needed no schema step: the later v46 (#878) changes no field', () => {
    expect(SCHEMA_VERSION).toBe(46);
  });
});
