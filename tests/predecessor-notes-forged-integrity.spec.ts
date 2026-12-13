/**
 * Forged-note integrity (#696, spec integrity 1 to 7; law 5): each fixture changes only the field under test on a copy of the
 * shipped content and asserts that rule's own message and no other. Then the copy-matches-value tests (Q1 N-Q1) and the pin
 * on the requirement keys (no key reads the forged note).
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { ContentError } from '../src/content/registry';
import { RequirementsSchema } from '../src/content/schema';

type Json = Record<string, any>;

function problemsOf(change: (raw: Json) => void): readonly string[] {
  const raw = structuredClone(RAW_CONTENT) as Json;
  change(raw);
  try { buildRegistry(raw as RawContent); } catch (error) { if (error instanceof ContentError) return error.problems; throw error; }
  return [];
}
const manifest = (raw: Json): Json => raw.lineage.predecessorNotes as Json;
const forged = (raw: Json): Json => manifest(raw).forged as Json;
const FORGED = CONTENT.lineage.predecessorNotes?.forged;

describe('the shipped content passes', () => {
  it('has no problem', () => {
    expect(problemsOf(() => undefined)).toEqual([]);
  });
});

describe('integrity rules (spec "Content and integrity")', () => {
  it('1: each template uses exactly its own placeholders', () => {
    expect(problemsOf((raw) => { forged(raw).trueHeld = 'I held the note in the hand of {helds}.'; }))
      .toEqual(['forged note: trueHeld must use exactly {held} (found: {helds})']);
    expect(problemsOf((raw) => { forged(raw).lie = 'I paid for the other one. Take it up; it is yours.'; }))
      .toEqual(['forged note: lie must use exactly {other} (found: none)']);
    expect(problemsOf((raw) => { forged(raw).takeUp.logText = 'FORGED: {held} left nothing.'; }))
      .toEqual(['forged note: takeUp.logText must use exactly {hand} (found: {held})']);
    expect(problemsOf((raw) => { forged(raw).blockedLine = 'Answer {hand} first, then come back.'; }))
      .toEqual(['forged note: blockedLine must use exactly none (found: {hand})']);
    expect(problemsOf((raw) => { manifest(raw).standingLine = 'No life of yours ({hand}) leaves notes here.'; }))
      .toEqual(['predecessor notes: standingLine uses {hand}, which it does not fill (allowed: none)']);
  });

  it('2: taking it up only costs: a positive lock rise, a log line and its category, and nothing else', () => {
    expect(problemsOf((raw) => { forged(raw).takeUp.aegisLockDelta = -20; }))
      .toEqual(['forged note: takeUp.aegisLockDelta must be above 0']);
    expect(problemsOf((raw) => { forged(raw).takeUp.understandingDelta = 1000; }))
      .toEqual(['forged note: takeUp may set only aegisLockDelta, logText and logCategory (sets understandingDelta)']);
    expect(problemsOf((raw) => { forged(raw).takeUp.grantsTrait = 'GHOST'; }))
      .toEqual(['forged note: takeUp may set only aegisLockDelta, logText and logCategory (sets grantsTrait)']);
    expect(problemsOf((raw) => { forged(raw).takeUp.setsNarrativeFlag = 'forged_taken'; }))
      .toEqual(['forged note: takeUp may set only aegisLockDelta, logText and logCategory (sets setsNarrativeFlag)']);
  });

  it('3: the place exists and holds exactly two lead notes', () => {
    expect(problemsOf((raw) => { forged(raw).place = 'host_crossing'; }))
      .toEqual(['forged note: place "host_crossing" must hold exactly two lead notes (holds 0)']);
  });

  it('4: minIteration is at least 3', () => {
    expect(problemsOf((raw) => { forged(raw).minIteration = 2; }))
      .toEqual(['forged note: minIteration must be at least 3; it needs a struck life that held a note found from life 2']);
  });

  it('5: the composed text is at most 320 characters with 11-character hands', () => {
    expect(problemsOf((raw) => { forged(raw).trueEnding = 'The hunter found me in Phase {phase}. ' + 'It was quiet for a long time before that. '.repeat(5); }))
      .toEqual(['forged note: the composed text must be at most 320 characters with 11-character hands (is 358)']);
  });

  it('6: no new string holds a tell\'s wording', () => {
    const tell = [...CONTENT.observation.tells.values()][0];
    if (tell === undefined) throw new Error('no tell');
    expect(problemsOf((raw) => { forged(raw).lie = 'I paid for the one in the hand of {other}. ' + tell.present + '. Take it up.'; }))
      .toEqual([`forged note: lie holds the wording of tell "${tell.id}"`]);
    expect(problemsOf((raw) => { manifest(raw).standingLine = 'No life leaves notes here. ' + tell.present + '.'; }))
      .toEqual([`forged note: standingLine holds the wording of tell "${tell.id}"`]);
  });

  it('7: no genuine note uses the forgery\'s log-like wording', () => {
    expect(problemsOf((raw) => { manifest(raw).notes[0].text = 'Out here in Phase 2 some luck is real and some was set down for you to pick up.'; }))
      .toEqual(['predecessor note "pn_both_kinds": text must not say "Phase " or "in the hand of"; only the forgery talks like a log']);
    expect(problemsOf((raw) => { manifest(raw).notes[1].text = 'The hunter sweeps the routes. I took the one in the hand of ckpt-0389 and went quiet.'; }))
      .toEqual(['predecessor note "pn_past_the_hunter": text must not say "Phase " or "in the hand of"; only the forgery talks like a log']);
  });
});

describe('the copy states the value (Q1 N-Q1)', () => {
  it('the "+20" in the take-up line and the outcome line equals aegisLockDelta', () => {
    const delta = FORGED?.takeUp.aegisLockDelta;
    expect(delta).toBe(20);
    for (const text of [FORGED?.takeUp.logText ?? '', FORGED?.outcomeLine ?? '']) {
      expect(text.match(/AEGIS lock \+(\d+)/)?.[1], text).toBe(String(delta));
    }
  });
});

describe('no requirement reads the forged note (spec "Never evidence")', () => {
  it('the requirement keys are exactly these; a new key is a reviewed change', () => {
    expect(Object.keys(RequirementsSchema.shape)).toEqual(['resolvedDilemmas', 'forbidsResolvedDilemmas', 'requiresSurveillance', 'minEpistemicDrift',
      'requiredNarrativeFlag', 'forbiddenNarrativeFlags', 'requiresActiveConditioningMark', 'requiresMaxDriftShardAnomaly', 'nodes', 'phaseAtLeast',
      'minThermal', 'minSuspicion', 'maxSuspicion', 'minAlertLevel', 'maxAlertLevel', 'minAegisLock', 'minUnderstanding', 'minCapital', 'minTrust',
      'forbidsTraits', 'forbidsNodes', 'heldNote', 'minIteration', 'maxIteration', 'campaignOutcome', 'campaignFact', 'forbidsCampaignFacts',
      'traitFallback', 'assignment', 'pilotEligible', 'accessContexts', 'reviewStandings', 'minPilotBatches', 'campaignObligations',
      'forbidsInheritedFacts', 'requiresCapability', 'lastRaid', 'huntedForScale', 'relevanceThreshold', 'relevanceStances', 'routeProvenance']);
  });
});
