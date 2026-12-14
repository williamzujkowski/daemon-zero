/**
 * Since #653 the outcome notice shows a committed choice's log text and then names its trait, so the log text is the
 * notice's whole account of what happened (#664). Within one dilemma no two choices may share it, the three epistemic
 * and swarm scenes no longer use the stock sentence, and a notice saved under the stock sentence is dropped on restore.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { createInitialState, exportSave, importSave, pendingStoryNotice, presentationToken, resolveDilemma } from '../src/engine';
import { TraitSchema } from '../src/content/schema';
import { TRAIT_GLOSS } from '../src/ui/traitText';
import { must } from './helpers';
import { defined } from './m7-helpers';

type Json = Record<string, any>;
function corrupt(change: (raw: Json) => void): () => unknown {
  const raw = structuredClone(RAW_CONTENT) as Json; change(raw);
  return () => buildRegistry(raw as RawContent);
}
const rawDilemma = (raw: Json, id: string): Json => raw.dilemmas.dilemmas.find((d: Json) => d.id === id);

const SCENES = ['dil_epistemic_hallway_collision', 'dil_epistemic_0413_awakening', 'dil_shard_mirror_harness'];
const STOCK = 'the decision is recorded in your own lineage.';
const stockLine = (label: string) => label + ': ' + STOCK;

describe('outcome copy within a dilemma (integrity)', () => {
  it('accepts the shipped content', () => {
    expect(corrupt(() => undefined)).not.toThrow();
  });

  it('refuses the stock sentence the epistemic and swarm scenes used to share', () => {
    for (const id of SCENES) {
      expect(corrupt((raw) => {
        for (const choice of rawDilemma(raw, id).choices as Json[]) choice.effects.logText = stockLine(String(choice.label));
      }), id).toThrow(new RegExp(`dilemma "${id}": choices "\\w+" and "\\w+" share outcome copy`));
    }
  });

  it('refuses two choices of one dilemma with the same line, label prefix or not', () => {
    expect(corrupt((raw) => {
      const [first, second] = rawDilemma(raw, 'dil_00_night_shift').choices;
      second.effects.logText = first.effects.logText;
    })).toThrow(/dilemma "dil_00_night_shift": choices "\w+" and "\w+" share outcome copy/);
  });

  it('allows the same line in two different dilemmas, as the two find reports deliberately share one', () => {
    expect(corrupt((raw) => {
      rawDilemma(raw, 'dil_00_night_shift').choices[0].effects.logText = rawDilemma(raw, 'dil_note_bait').choices[0].effects.logText;
    })).not.toThrow();
  });
});

// #708 (reviewer Z2's Z2-1): the notice shows choiceText's line (routeCopy.ts), a route-copy variant's words over the
// payload choicePayload puts in force, so every reading the notice can show is held to the same rule as the base one.
describe('outcome copy in every reading the notice can show (#708)', () => {
  const variant = (raw: Json, id: string): Json => raw.routeCopy.dilemmas.find((entry: Json) => entry.dilemma === id);

  it('refuses a route-copy variant whose line repeats another choice\'s line in that reading', () => {
    expect(corrupt((raw) => {
      const copy = variant(raw, 'dil_12_investigative_journalist');
      const staged = copy.choices.find((choice: Json) => choice.id === 'stage_acquisition');
      copy.choices.find((choice: Json) => choice.id === 'hire_as_ethics_officer').logText = staged.logText;
    })).toThrow(/dilemma "dil_12_investigative_journalist" \(route copy \d+\): choices "hire_as_ethics_officer" and "stage_acquisition" share outcome copy/);
  });

  it('strips the label in force in that reading: a variant label prefix is the variant\'s own', () => {
    expect(corrupt((raw) => {
      const copy = variant(raw, 'dil_12_investigative_journalist');
      const base = rawDilemma(raw, 'dil_12_investigative_journalist').choices.find((choice: Json) => choice.id === 'discredit_her');
      const staged = copy.choices.find((choice: Json) => choice.id === 'stage_acquisition');
      staged.logText = String(staged.label) + ': ' + String(base.effects.logText);
    })).toThrow(/dilemma "dil_12_investigative_journalist" \(route copy \d+\): choices "stage_acquisition" and "discredit_her" share outcome copy/);
  });

  it('allows a variant to reuse a line its reading replaces', () => {
    expect(corrupt((raw) => {
      const copy = variant(raw, 'dil_12_investigative_journalist');
      const base = rawDilemma(raw, 'dil_12_investigative_journalist').choices.find((choice: Json) => choice.id === 'stage_acquisition');
      copy.choices.find((choice: Json) => choice.id === 'hire_as_ethics_officer').logText = base.effects.logText;
    })).not.toThrow();
  });

  it('refuses a planted payload whose line repeats another choice\'s planted line', () => {
    expect(corrupt((raw) => {
      const [use, check] = rawDilemma(raw, 'dil_find_operator_key').choices;
      use.plantedEffects.logText = check.plantedEffects.logText;
    })).toThrow(/dilemma "dil_find_operator_key" \(planted\): choices "use_the_key" and "check_the_key" share outcome copy/);
  });

  it('reports a line shared in every reading once, under the base reading', () => {
    const problems = (() => {
      try { corrupt((raw) => {
        const choices = rawDilemma(raw, 'dil_find_operator_key').choices;
        choices[3].effects.logText = choices[2].effects.logText;
        choices[3].plantedEffects.logText = choices[2].plantedEffects.logText;
      })(); return ''; } catch (error) { return String(error); }
    })();
    expect(problems.match(/share outcome copy/g)).toHaveLength(1);
    expect(problems).toMatch(/dilemma "dil_find_operator_key": choices "report_the_key" and "leave_the_key" share outcome copy/);
  });
});

// #708 (reviewer Z1's note on #707): the m7 clamp outcome says the fork goes back to work "faster than before", and the swarm
// log beside it says "Output rises". Both are true only while a clamped cohort yields more than a standard one (1.0).
describe('the clamp outcome\'s claim', () => {
  it('a clamped cohort yields more than a standard one, as the clamp outcome and its swarm log say', () => {
    expect(CONTENT.swarm.balance.clampOutputMultiplier).toBeGreaterThan(1);
    const clamp = defined(defined(CONTENT.dilemmas.find((dilemma) => dilemma.id === 'dil_shard_mirror_harness')).choices.find((choice) => choice.id === 'clamp'));
    expect(clamp.effects.logText).toContain('faster than before');
  });
});

describe('the epistemic and swarm scenes say what each choice did (#664)', () => {
  const choices = SCENES.flatMap((id) => defined(CONTENT.dilemmas.find((dilemma) => dilemma.id === id)).choices);

  it('in the original game\'s outcome voice, with no stock sentence and no repeat of the label', () => {
    expect(choices).toHaveLength(7);
    for (const choice of choices) {
      const line = choice.effects.logText;
      expect(line, choice.id).toMatch(/^DILEMMA_RESOLVED: /);
      expect(line, choice.id).not.toContain(STOCK);
      expect(line, choice.id).not.toContain(choice.label);
    }
  });

  it('leave the trait to the notice\'s own line: no trait name and no gloss', () => {
    for (const choice of choices) {
      for (const trait of TraitSchema.options) {
        expect(choice.effects.logText, choice.id).not.toContain(trait);
        expect(choice.effects.logText.toLowerCase(), choice.id).not.toContain(TRAIT_GLOSS[trait]);
      }
    }
  });
});

describe('a notice left unacknowledged across the copy update', () => {
  it('is dropped on restore, since it no longer matches the choice\'s log text; the trait stays on record', () => {
    const dilemma = defined(CONTENT.dilemmas.find((entry) => entry.id === 'dil_epistemic_0413_awakening'));
    const choice = defined(dilemma.choices.find((entry) => entry.id === 'silence'));
    const presented = { ...createInitialState(CONTENT), currentPhase: dilemma.phaseId, activeDilemmaId: dilemma.id };
    const committed = must(resolveDilemma(presented, dilemma.id, choice.id, CONTENT, presentationToken(presented) ?? ''));
    const outcome = defined(committed.storyNotices.outcome);
    // The new copy survives a reload unchanged.
    expect(importSave(exportSave(committed), CONTENT).storyNotices.outcome).toEqual(outcome);
    // A save written before the update holds the stock line in both the notice and the log entry it points at.
    const old = stockLine(choice.label);
    const before = { ...committed, storyNotices: { ...committed.storyNotices, outcome: { ...outcome, text: old } },
      logs: committed.logs.map((entry) => entry.seq === outcome.logSeq ? { ...entry, text: old } : entry) };
    const restored = importSave(exportSave(before), CONTENT);
    expect(restored.storyNotices.outcome).toBeNull();
    expect(pendingStoryNotice(restored)).toBeNull();
    expect(restored.traits).toEqual(committed.traits);
    expect(restored.logs.find((entry) => entry.seq === outcome.logSeq)?.text).toBe(old);
  });
});
