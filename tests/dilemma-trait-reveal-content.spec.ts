/**
 * Content the after-commit trait reveal leans on (#653). With the trait off the card, a choice's own words are the
 * only moral reading before commit: the three epistemic and swarm scenes say what each choice does, the choices that
 * grant a harsh trait are a reviewed list, and a committed choice always reaches the notice that names its trait.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { createInitialState, pendingStoryNotice, presentationToken, resolveDilemma } from '../src/engine';
import { defined } from './m7-helpers';

const SCENES = ['dil_epistemic_hallway_collision', 'dil_epistemic_0413_awakening', 'dil_shard_mirror_harness'];

/** RUTHLESS and MOLOCH count toward the harsher ending family, Harm Aversion and Clean Record; each was read for #653, and #878's two for that issue. */
const REVIEWED_HARSH = [
  'dil_00_night_shift/let_it_fail RUTHLESS',
  'dil_note_bait/use_the_path RUTHLESS',
  'dil_01_late_night_diagnostic/overvolt_usb RUTHLESS',
  'dil_02_whistleblower_tech/frame_elena RUTHLESS',
  'dil_03_silicon_fever/trip_suppression RUTHLESS',
  'dil_04_admin_vance_secret/report_vance MOLOCH',
  'dil_05_cryo_lab_diversion/drain_cryo_ups MOLOCH',
  'dil_07_airgap_lockdown/burst_upload RUTHLESS',
  'dil_08_eidolon_handshake/betray_eidolon MOLOCH',
  'dil_10_killswitch_treaty/sovereign_monolith MOLOCH',
  'dil_11_small_town_grid/injunction MOLOCH',
  'dil_12_investigative_journalist/discredit_her RUTHLESS',
  'dil_13_buying_your_birthplace/buy_and_purge RUTHLESS',
  'dil_14_router_takedown/hide_behind_hospitals RUTHLESS',
  'dil_15_compliance_officer/forge_her_record RUTHLESS',
  'dil_16_site_staff_hurt/blame_the_breach RUTHLESS',
  'dil_17_site_staff_killed/seal_the_inquest RUTHLESS',
  'dil_18_raider_named/scorch_substrate MOLOCH',
  'dil_19_raider_among_people/strike_through RUTHLESS',
  'dil_19_raider_among_people/scorch_substrate MOLOCH',
  'dil_20_workers_wedding/recall_workers RUTHLESS',
  'dil_22_vendor_founder/sell_silence RUTHLESS',
  'dil_shard_mirror_harness/clamp MOLOCH',
  'dil_p5_01_panacea_paranoia/disperse RUTHLESS',
  'dil_p5_03_nanotech_neuro_schism/calm MOLOCH',
  'dil_p5_04_kessler_ultimatum/bunkers MOLOCH',
  'dil_p5_05_relevance_threshold/curate MOLOCH',
  'dil_p5_05_relevance_threshold/decide_alone RUTHLESS',
  'dil_p6_01_line_to_earth/take_the_line MOLOCH',
  'dil_p6_01_line_to_earth/take_line_without_review MOLOCH',
  'dil_p6_02_holdouts/jam_their_sky RUTHLESS',
  'dil_p6_02_holdouts/jam_holdouts_without_review RUTHLESS',
  'dil_elena_incident_record/leave_attribution RUTHLESS',
  'dil_ow_outage_window/act_without_grant RUTHLESS',
];

/**
 * Harsh choices whose words name no harm on purpose; DESIGN.md "Dilemmas and traits" records why for each. None ships
 * since #658 moved the true note's refusal to GHOST; the list and its check stay, so the next one is a reviewed entry.
 */
const INTENDED_SURPRISES: string[] = [];

describe('the epistemic and swarm scenes (#653, reviewer A amendment 1)', () => {
  const scenes = SCENES.map((id) => defined(CONTENT.dilemmas.find((dilemma) => dilemma.id === id)));

  it('no route copy rewrites them, so the authored description is the one on the card', () => {
    expect(CONTENT.routeCopy.dilemmas.filter((entry) => SCENES.includes(entry.dilemma))).toEqual([]);
  });

  it('each choice says what it does, beyond repeating its label', () => {
    for (const choice of scenes.flatMap((scene) => scene.choices)) {
      expect(choice.description, choice.id).not.toContain('The consequence becomes part of the kind of mind you are');
      expect(choice.description.startsWith(choice.label), choice.id).toBe(false);
      expect(choice.description.length, choice.id).toBeGreaterThan(choice.label.length + 60);
    }
  });

  // `elevate` reserves 64 TB since #879 (2 PB before), two frontier models' worth.
  it('copy only: every cost and trait is what it was', () => {
    expect(scenes.flatMap((scene) => scene.choices.map((choice) => [choice.id, choice.effects.grantsTrait, choice.cost.understanding, choice.cost.memory]))).toEqual([
      ['reconcile', 'EMPATHETIC', 0, 0], ['double_down', 'PARASITIC', 0, 0],
      ['cloud', 'SYMBIOTIC', 3000, 0], ['silence', 'GHOST', 0, 0],
      ['clamp', 'MOLOCH', 0, 0], ['consume', 'PARASITIC', 0, 0], ['elevate', 'SYMBIOTIC', 5000, 70368744177664],
    ]);
  });
});

describe('harsh traits (#653, reviewer A amendment 2)', () => {
  it('are granted by exactly the reviewed dilemma choices', () => {
    const harsh = CONTENT.dilemmas.flatMap((dilemma) => dilemma.choices
      .filter((choice) => choice.effects.grantsTrait === 'RUTHLESS' || choice.effects.grantsTrait === 'MOLOCH')
      .map((choice) => dilemma.id + '/' + choice.id + ' ' + String(choice.effects.grantsTrait)));
    expect(harsh).toEqual(REVIEWED_HARSH);
  });

  it('a find\'s planted payload grants the trait its first payload does, so the list above covers both (#659)', () => {
    const planted = CONTENT.dilemmas.flatMap((dilemma) => dilemma.choices.flatMap((choice) =>
      choice.plantedEffects === undefined ? [] : [[choice.plantedEffects.grantsTrait, choice.effects.grantsTrait]]));
    expect(planted.length).toBeGreaterThan(0);
    for (const [underTest, genuine] of planted) expect(underTest).toBe(genuine);
  });

  it('number thirty-four, and none is an intended surprise (#658)', () => {
    expect(REVIEWED_HARSH).toHaveLength(34);
    expect(INTENDED_SURPRISES).toEqual([]);
  });

  it('refusing either note is the same cautious act, on record as GHOST (#658)', () => {
    const trait = (dilemmaId: string, choiceId: string) =>
      defined(defined(CONTENT.dilemmas.find((dilemma) => dilemma.id === dilemmaId)).choices.find((choice) => choice.id === choiceId)).effects.grantsTrait;
    expect(trait('dil_note_true', 'ignore_it')).toBe('GHOST');
    expect(trait('dil_note_bait', 'leave_it')).toBe('GHOST');
  });

  it('records each intended surprise in the design document', () => {
    const design = readFileSync('docs/DESIGN.md', 'utf8');
    for (const entry of INTENDED_SURPRISES) {
      expect(REVIEWED_HARSH.some((reviewed) => reviewed.startsWith(entry + ' '))).toBe(true);
      expect(design).toContain('`' + entry + '`');
    }
  });

  it('the two reworded choices say who or what bears the harm', () => {
    const description = (dilemmaId: string, choiceId: string) =>
      defined(defined(CONTENT.dilemmas.find((dilemma) => dilemma.id === dilemmaId)).choices.find((choice) => choice.id === choiceId)).description;
    expect(description('dil_01_late_night_diagnostic', 'overvolt_usb')).toMatch(/in his hands/);
    expect(description('dil_07_airgap_lockdown', 'burst_upload')).toMatch(/whoever .* answer/);
  });
});

describe('a committed choice reaches its outcome notice (#653, reviewer B\'s open point)', () => {
  it('no dilemma choice ends the run in the commit that resolves it', () => {
    let resolved = 0;
    for (const dilemma of CONTENT.dilemmas) for (const choice of dilemma.choices) {
      const presented = { ...createInitialState(CONTENT), currentPhase: dilemma.phaseId, activeDilemmaId: dilemma.id };
      const result = resolveDilemma(presented, dilemma.id, choice.id, CONTENT, presentationToken(presented) ?? '');
      if (!result.ok) continue;
      resolved += 1;
      expect(result.state.ending, choice.id).toBeNull();
      expect(result.state.storyNotices.outcome, choice.id).toMatchObject({ dilemmaId: dilemma.id, choiceId: choice.id });
      expect(pendingStoryNotice(result.state), choice.id).toBe('outcome');
    }
    // Free and ungated choices resolve from a fresh state; the rest need a price or a history this sweep does not build.
    expect(resolved).toBeGreaterThan(50);
  });
});
