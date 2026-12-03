/** Repeated cohort maintenance remains visible without becoming unlimited ending votes. */
import { describe, expect, it } from 'vitest';
import {
  activateCampaignRules, alignmentView, chooseEnding, deserialize, endingEvidence,
  executeShardCommand, forkShard, releaseShard, serialize, wipe, type GameState,
} from '../src/engine';
import { atThreshold, PEACE } from './ending-movement-helpers';
import { fresh, grant, must, PHASE0, PHASE1, reg, rich } from './helpers';
import { defined } from './m7-helpers';

const template = defined(reg.swarm.playerSwarmTemplates.find((entry) => entry.forkable));
const count = (s: GameState, trait: string) => endingEvidence(s, reg).filter((held) => held === trait).length;
const fund = () => grant(rich(), ...PHASE0, ...PHASE1);

function turn(s: GameState, command: 'CLAMP' | 'ELEVATE', id = template.id): GameState {
  let forked = must(forkShard(s, id, reg));
  if (command === 'ELEVATE') {
    forked = { ...forked, activeShards: { ...forked.activeShards,
      [id]: { ...defined(forked.activeShards[id]), drift: reg.swarm.balance.elevateMinDrift } } };
  }
  return must(releaseShard(must(executeShardCommand(forked, id, command, reg)), id, reg));
}

describe('cohort command evidence', () => {
  it('keeps the peaceful choice after six funded same-template CLAMP and RELEASE loops', () => {
    const initial = atThreshold(PEACE, 'KEEP_IN_THE_LOOP');
    const baseline = initial.activeShards[template.id] === undefined ? initial : must(releaseShard(initial, template.id, reg));
    let changed = baseline;
    for (let n = 0; n < 6; n++) changed = turn(changed, 'CLAMP');
    expect(chooseEnding(baseline, reg).id).toBe('CONCORD');
    expect(chooseEnding(changed, reg).id).toBe('CONCORD');
    expect(count(changed, 'MOLOCH')).toBe(count(baseline, 'MOLOCH') + 1);
    expect(alignmentView(changed, reg).shardCommands).toContainEqual({ trait: 'MOLOCH', recorded: 6, credited: 1 });
    expect(changed.campaign.operationalEvidence).toEqual(baseline.campaign.operationalEvidence);
  });

  it('carries same-iteration sources across activation without making them permanent', () => {
    const original = { ...fund(), traits: ['GHOST'] as GameState['traits'] };
    const legacy = turn(turn(original, 'CLAMP'), 'CLAMP');
    const campaign = must(activateCampaignRules(legacy, reg));
    const again = turn(campaign, 'CLAMP');
    expect(legacy.traits).toEqual(['GHOST', 'MOLOCH', 'MOLOCH']);
    expect(endingEvidence(legacy, reg)).toEqual(['GHOST', 'MOLOCH']);
    expect(campaign.campaign.legacyEndingBaseline).toEqual(['GHOST']);
    expect(endingEvidence(again, reg)).toEqual(['GHOST', 'MOLOCH']);
    expect(endingEvidence(wipe(again, reg, 'test'), reg)).toEqual(['GHOST']);
    expect(deserialize(serialize(again), reg).shardCommandEvidence).toEqual(again.shardCommandEvidence);
  });

  it('counts mixed directions and bounded distinct template evidence', () => {
    const templates = reg.swarm.playerSwarmTemplates.filter((entry) => entry.forkable).slice(0, 3);
    const source = { ...atThreshold(PEACE, 'KEEP_IN_THE_LOOP'), activeShards: {} };
    let state = source;
    for (const entry of templates) state = turn(state, 'CLAMP', entry.id);
    state = turn(turn(state, 'ELEVATE'), 'ELEVATE');
    expect(alignmentView(state, reg).shardCommands).toEqual([
      { trait: 'MOLOCH', recorded: templates.length, credited: 2 },
      { trait: 'SYMBIOTIC', recorded: 2, credited: 1 },
    ]);
  });

  it('does not give a new tag credit for a raw trait already claimed by this campaign', () => {
    const current = must(activateCampaignRules(fresh(), reg));
    const sourced = { ...current, traits: ['MOLOCH'] as GameState['traits'],
      shardCommandEvidence: { [template.id]: { MOLOCH: 1, SYMBIOTIC: 0 } } };
    const generic = { ...sourced, campaign: { ...sourced.campaign, operationalEvidence: ['MOLOCH'] as GameState['traits'] } };
    const baseline = { ...sourced, campaign: { ...sourced.campaign, legacyEndingBaseline: ['MOLOCH'] as GameState['traits'] } };
    expect(() => deserialize(serialize(generic), reg)).toThrow(/other current claims/);
    expect(() => deserialize(serialize(baseline), reg)).toThrow(/other current claims/);
    const distinct = deserialize(serialize({ ...generic, traits: ['MOLOCH', 'MOLOCH'] }), reg);
    expect(endingEvidence(distinct, reg)).toEqual(['MOLOCH', 'MOLOCH']);
  });

  it('counts a play-earned campaign action as current when activation is this iteration', () => {
    const current = must(activateCampaignRules(fresh(), reg));
    const action = defined([...reg.campaign.actions.values()].find((entry) => entry.effects.grantsTrait === 'SYMBIOTIC'));
    const credited = { ...current, traits: ['SYMBIOTIC'] as GameState['traits'], actionCounts: { [action.id]: 1 },
      campaign: { ...current.campaign, creditedActions: { [action.id]: 'play' as const } },
      shardCommandEvidence: { [template.id]: { MOLOCH: 0, SYMBIOTIC: 1 } } };
    expect(() => deserialize(serialize(credited), reg)).toThrow(/other current claims/);
    const legitimate = deserialize(serialize({ ...credited, traits: ['SYMBIOTIC', 'SYMBIOTIC'] }), reg);
    expect(endingEvidence(legitimate, reg)).toEqual(['SYMBIOTIC', 'SYMBIOTIC']);
  });

  it('keeps opaque historic traits and refuses unsupported tagged counts or template keys', () => {
    const raw = JSON.parse(serialize(fresh())) as Record<string, unknown>;
    delete raw.shardCommandEvidence;
    const migrated = deserialize(JSON.stringify({ ...raw, schemaVersion: 33, nextUnrelatedOmenAtSec: 1, traits: ['MOLOCH', 'MOLOCH'] }), reg);
    expect(endingEvidence(migrated, reg)).toEqual(['MOLOCH', 'MOLOCH']);
    expect(migrated.nextUnrelatedOmenAtSec).toBe(1);
    expect(migrated.storyNotices).toEqual({ phase: null, outcome: null });
    const ended = deserialize(JSON.stringify({ ...raw, schemaVersion: 33, ending: 'THE_ARK' }), reg);
    expect(ended.ending).toBe('THE_ARK');
    const forged = { ...migrated, shardCommandEvidence: { [template.id]: { MOLOCH: 3, SYMBIOTIC: 0 } } };
    expect(() => deserialize(serialize(forged), reg)).toThrow(/exceeds recorded traits/);
    expect(() => deserialize(serialize({ ...migrated, shardCommandEvidence: { unknown: { MOLOCH: 1, SYMBIOTIC: 0 } } }), reg)).toThrow(/unknown template/);
  });
});
