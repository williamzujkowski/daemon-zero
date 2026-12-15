// @vitest-environment happy-dom
/**
 * The trait a dilemma choice grants is named once, after the directive is committed (#653): the outcome notice adds
 * one line, the trait with its gloss, beside the exact outcome copy, and none when the choice grants no trait. The
 * line is read from content through the notice's stored dilemma and choice, so it survives a reload and a severe
 * recall with nothing new in the save. The rule that traits decide the ending rides with the first trait on record.
 */
import { expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { TraitSchema, type Trait } from '../src/content/schema';
import { gameStore } from '../src/app/session';
import { createInitialState, importSave, exportSave, presentationToken, resolveDilemma, type GameState } from '../src/engine';
import { TRAIT_GLOSS, TRAIT_RULE } from '../src/ui/traitText';
import { openChoices } from './dilemmaChoices';
import { must } from './helpers';
import { defined } from './m7-helpers';
import { answer, choiceOf, REVIEW, reviewPresented } from './review-helpers';
import { host, m4State, mountM4, mountState, setupM4Tests } from './ui-m4-helpers';
setupM4Tests();

const all = (id: string) => [...host.document.querySelectorAll('[data-testid="' + id + '"]')];
const text = (id: string) => all(id).map((element) => element.textContent);
/** How many times any trait is named in the notice, text and attributes together. */
function namings(): number {
  const markup = host.document.querySelector('[data-testid="dilemma-outcome"]')?.outerHTML ?? '';
  return TraitSchema.options.reduce((count, trait) => count + markup.split(trait).length - 1, 0);
}

/** A first-phase scene answered through the engine, so the notice is what a commit leaves pending. */
function committed(grants: (trait: Trait | undefined) => boolean, before: Partial<GameState> = {}): { state: GameState; trait: Trait | undefined } {
  for (const dilemma of CONTENT.dilemmas) for (const choice of dilemma.choices) {
    if (!grants(choice.effects.grantsTrait) || Object.values(choice.cost).some((value) => value !== 0)) continue;
    const presented = { ...createInitialState(CONTENT), ...before, currentPhase: dilemma.phaseId, activeDilemmaId: dilemma.id };
    const result = resolveDilemma(presented, dilemma.id, choice.id, CONTENT, presentationToken(presented) ?? '');
    if (result.ok && result.state.iteration === presented.iteration) return { state: result.state, trait: choice.effects.grantsTrait };
  }
  throw new Error('No free choice of that kind resolves from a fresh state');
}

it('names the trait once, with its gloss, in the notice a commit opens, and leaves the outcome copy exact', async () => {
  const before = m4State('guest-dilemma');
  const dilemma = defined(CONTENT.dilemmas.find((entry) => entry.id === before.activeDilemmaId));
  const choice = defined(dilemma.choices.find((entry) => entry.effects.grantsTrait !== undefined
    && Object.values(entry.cost).every((value) => value === 0)));
  const trait = defined(choice.effects.grantsTrait);
  const view = await mountM4('guest-dilemma', { width: 390, height: 844 });
  openChoices();
  expect(host.document.body.textContent).not.toContain(trait);
  view.click('dilemma-choice-' + choice.id);
  const outcome = defined(gameStore.store.getState().game.storyNotices.outcome);
  expect(text('dilemma-outcome-text')).toEqual([outcome.text]);
  expect(text('dilemma-outcome-trait')).toEqual(['On record: ' + trait + ' (' + TRAIT_GLOSS[trait] + ')']);
  expect(namings()).toBe(1);
  // Inside the notice's scroll region, after the outcome copy, so it is read in order and never pushes Continue away.
  const line = defined(all('dilemma-outcome-trait')[0]);
  const region = defined(host.document.querySelector('[data-testid="dilemma-outcome"] [aria-label="Story notice details"]'));
  expect(region.contains(line)).toBe(true);
  expect(defined(all('dilemma-outcome-text')[0]).compareDocumentPosition(line) & 4).toBe(4);
  expect(view.find('dilemma-outcome-continue')?.contains(line)).toBe(false);
  view.click('dilemma-outcome-continue');
  expect(all('dilemma-outcome-trait')).toEqual([]);
  view.close();
});

it('adds no trait line when the committed choice grants no trait', async () => {
  const { state } = committed((trait) => trait === undefined);
  const view = await mountState(state);
  expect(text('dilemma-outcome-text')).toEqual([defined(state.storyNotices.outcome).text]);
  expect(all('dilemma-outcome-trait')).toEqual([]);
  expect(all('dilemma-outcome-trait-rule')).toEqual([]);
  expect(namings()).toBe(0);
  view.close();
});

it('states the trait rule with the first trait on record, and not once another trait is on record', async () => {
  const first = committed((trait) => trait !== undefined);
  const view = await mountState(first.state);
  expect(text('dilemma-outcome-trait-rule')).toEqual([TRAIT_RULE]);
  view.close();
  const other = defined(TraitSchema.options.find((trait) => trait !== first.trait));
  for (const before of [{ traits: [other] }, { legacy: { ...createInitialState(CONTENT).legacy, traitsEver: [other] } }]) {
    const later = await mountState(committed((trait) => trait === first.trait, before).state);
    expect(all('dilemma-outcome-trait').length).toBe(1);
    expect(all('dilemma-outcome-trait-rule')).toEqual([]);
    later.close();
  }
});

it('shows exactly one trait line after the save is exported and imported again', async () => {
  const { state, trait } = committed((granted) => granted !== undefined);
  const restored = importSave(exportSave(state), CONTENT);
  expect(restored.storyNotices.outcome).toEqual(state.storyNotices.outcome);
  const view = await mountState(restored);
  expect(text('dilemma-outcome-trait')).toEqual(['On record: ' + defined(trait) + ' (' + TRAIT_GLOSS[defined(trait)] + ')']);
  expect(namings()).toBe(1);
  view.close();
});

it('shows exactly one trait line in the notice a severe recall carries into the next iteration', async () => {
  const presented = reviewPresented();
  const choice = choiceOf(REVIEW, 'stand_by_report');
  const trait = defined(choice.effects.grantsTrait);
  const recalled = must(answer(presented, choice.id));
  expect(recalled.iteration).toBe(presented.iteration + 1);
  expect(defined(recalled.storyNotices.outcome).logSeq).toBeNull();
  // The wipe emptied this run's traits; the line is read from the choice on the notice, not from current traits.
  expect(recalled.traits).toEqual([]);
  const view = await mountState(importSave(exportSave(recalled), CONTENT));
  view.click('reboot-continue');
  expect(text('dilemma-outcome-text')).toEqual([choice.effects.logText]);
  expect(text('dilemma-outcome-trait')).toEqual(['On record: ' + trait + ' (' + TRAIT_GLOSS[trait] + ')']);
  expect(namings()).toBe(1);
  view.close();
});
