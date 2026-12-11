// @vitest-environment happy-dom
/**
 * A granted trait is glossed where it is named (#377): "Trait: MOLOCH" alone said nothing. The gloss
 * says what kind of choice it records and never which ending it leads to, so it cannot spoil the table.
 * An action card names its trait before it is bought; a dilemma card does not (#653), and the same trait
 * is named, glossed, once that dilemma's directive is committed (ui-dilemma-outcome-trait.spec.ts).
 */
import type { Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { TraitSchema } from '../src/content/schema';
import { gameStore } from '../src/app/session';
import { createInitialState } from '../src/engine';
import { ActionCard } from '../src/ui/ActionsPanel';
import DilemmaModal from '../src/ui/DilemmaModal';
import { TRAIT_GLOSS, TRAIT_RULE, traitWithGloss } from '../src/ui/traitText';
import { openChoices } from './dilemmaChoices';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
let close = (): void => undefined;
afterEach(() => { close(); });

/** Mounts one element on the store's current game and returns the document body it rendered into. */
async function mounted(element: ReturnType<typeof createElement>) {
  const container = host.document.createElement('div');
  host.document.body.appendChild(container);
  const root = createRoot(container as never);
  await act(async () => { root.render(element); await Promise.resolve(); });
  close = () => { act(() => { root.unmount(); }); container.remove(); close = () => undefined; };
  return host.document.body;
}

describe('trait glosses (#377)', () => {
  it('glosses every trait the schema allows, each in its own words', () => {
    const glosses = TraitSchema.options.map((trait) => TRAIT_GLOSS[trait]);
    expect(glosses.every((gloss) => gloss.length > 0)).toBe(true);
    expect(new Set(glosses).size).toBe(TraitSchema.options.length);
  });

  it('never names an ending, so a choice card cannot spoil which ending a trait feeds', () => {
    const titles = CONTENT.endings.map((ending) => ending.title.toLowerCase());
    for (const text of [...Object.values(TRAIT_GLOSS), TRAIT_RULE]) {
      for (const title of titles) expect(text.toLowerCase()).not.toContain(title);
    }
  });

  it('an action card that grants a trait shows the trait with its gloss before it is bought', async () => {
    gameStore.initialize(createInitialState(CONTENT), 0, null);
    const granting = [...CONTENT.actions.values()].filter((action) => action.effects.grantsTrait !== undefined);
    expect(granting.length).toBeGreaterThan(0);
    for (const action of granting) {
      const body = await mounted(createElement(ActionCard, { action }));
      const card = body.querySelector('[data-testid="action-card-' + action.id + '"]');
      expect(card?.querySelector('[data-testid="effect-trait"]')?.textContent)
        .toBe('Trait: ' + traitWithGloss(TraitSchema.parse(action.effects.grantsTrait)));
      close();
    }
  });

  it('a dilemma card that grants the same kind of trait shows neither the trait nor its gloss (#653)', async () => {
    const actionTraits = new Set([...CONTENT.actions.values()].flatMap((action) => action.effects.grantsTrait ?? []));
    const dilemma = CONTENT.dilemmas.find((entry) => entry.choices.every((choice) => choice.requirements === undefined)
      && entry.choices.some((choice) => actionTraits.has(choice.effects.grantsTrait ?? 'MOLOCH')));
    if (!dilemma) throw new Error('No dilemma grants a trait an action also grants');
    gameStore.initialize({ ...createInitialState(CONTENT), currentPhase: dilemma.phaseId, activeDilemmaId: dilemma.id }, 0, null);
    const body = await mounted(createElement(DilemmaModal));
    openChoices();
    const modal = body.querySelector('[data-testid="dilemma-modal"]');
    for (const choice of dilemma.choices) {
      const details = modal?.querySelector('[data-testid="dilemma-card-' + choice.id + '-details"]');
      // The card is there, with its description, and says nothing of the trait.
      expect(details?.textContent).toContain(choice.description);
      expect(details?.querySelector('[data-testid="effect-trait"]')).toBeNull();
    }
    expect(modal?.textContent).not.toContain('Trait:');
    for (const trait of TraitSchema.options) {
      expect(modal?.outerHTML).not.toContain(trait);
      expect(modal?.outerHTML).not.toContain(TRAIT_GLOSS[trait]);
    }
  });
});
