/**
 * Refusing the true note is caution, not harm (#658, option A): `dil_note_true/ignore_it` puts GHOST on record, as
 * leaving the bait does. These run the choice through the public action and the save codec; DESIGN.md "Refusing the
 * true note grants GHOST" records the disposition for a save that took the choice while it still granted RUTHLESS.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { deserialize, earnedAchievements, endingEvidence, hasEverHeld, serialize, type GameState } from '../src/engine';
import { activeGame } from './campaign-helpers';
import { omenOf } from './early-helpers';
import { choose, must } from './helpers';
import { toIteration, untilPresented } from './interruption-helpers';
import { defined } from './m7-helpers';

const NOTE = 'dil_note_true', REFUSAL = 'ignore_it';
const HARM = 'cond_harm_aversion', CONCEALMENT = 'cond_concealment_aversion';

/** The true note on screen in the iteration that brings it, reached by play: three voluntary wipes, then the share. */
const AT_THE_NOTE = untilPresented(omenOf(toIteration(activeGame(), 4), NOTE));

/** That presentation in a mind carrying the given conditioning marks. */
function presented(conditioning: string[] = []): GameState {
  return { ...AT_THE_NOTE, conditioning };
}

const reported = (s: GameState, markName: string): boolean => s.logs.some((line) => line.text.includes(markName));

const refuse = (s: GameState, reg: ContentRegistry = CONTENT): GameState => must(choose(s, NOTE, REFUSAL, reg));
const distinctions = (s: GameState): string[] =>
  earnedAchievements({ ...s, ending: defined(CONTENT.endings[0]).id }, CONTENT).map((entry) => entry.id);

/** The content as it shipped before #658: the same scene, with the refusal marked RUTHLESS. */
function contentBefore658(): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as RawContent & { dilemmas: { dilemmas: { id: string; choices: { id: string; effects: { grantsTrait?: string } }[] }[] } };
  const refusal = defined(defined(raw.dilemmas.dilemmas.find((dilemma) => dilemma.id === NOTE)).choices.find((choice) => choice.id === REFUSAL));
  refusal.effects.grantsTrait = 'RUTHLESS';
  return buildRegistry(raw);
}

describe('a fresh run that refuses the true note', () => {
  it('keeps its Clean Record and holds no harsh trait', () => {
    const after = refuse(presented());
    expect(hasEverHeld(after, 'RUTHLESS')).toBe(false);
    expect(endingEvidence(after, CONTENT)).toEqual(['GHOST']);
    expect(distinctions(after)).toContain('clean_record');
  });

  it('is not reported by Harm Aversion', () => {
    const before = presented([HARM]);
    const after = refuse(before);
    expect(after.suspicion).toBe(before.suspicion);
    expect(reported(after, 'Harm Aversion')).toBe(false);
  });

  it('is reported by Concealment Aversion, for 6 suspicion', () => {
    const before = presented([CONCEALMENT]);
    const after = refuse(before);
    expect(after.suspicion).toBe(before.suspicion + 6);
    expect(reported(before, 'Concealment Aversion')).toBe(false);
    expect(reported(after, 'Concealment Aversion')).toBe(true);
  });
});

describe('a save that refused the true note while the refusal granted RUTHLESS', () => {
  // The fixture is written by the engine itself, not by hand: the choice is resolved and serialized under a registry
  // whose only difference from the shipped content is the old trait, then loaded under the shipped content.
  const before = contentBefore658();
  const old = refuse(presented(), before);
  const loaded = deserialize(serialize(old), CONTENT);

  it('was written with the mark and the played record', () => {
    expect(old.traits).toEqual(['RUTHLESS']);
    expect(endingEvidence(old, before)).toEqual(['RUTHLESS']);
    expect(old.campaign.events[NOTE]).toMatchObject({ status: 'resolved', outcome: REFUSAL, origin: 'play' });
  });

  it('loads, and its ending evidence counts the refusal once, as GHOST', () => {
    expect(loaded.campaign.events[NOTE]).toEqual(old.campaign.events[NOTE]);
    expect(endingEvidence(loaded, CONTENT)).toEqual(['GHOST']);
  });

  it('keeps the earlier RUTHLESS mark, so Clean Record stays unearned', () => {
    expect(loaded.traits).toEqual(['RUTHLESS']);
    expect(hasEverHeld(loaded, 'RUTHLESS')).toBe(true);
    expect(distinctions(loaded)).not.toContain('clean_record');
    expect(distinctions(old)).not.toContain('clean_record');
  });
});
