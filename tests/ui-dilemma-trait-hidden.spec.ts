// @vitest-environment happy-dom
/**
 * A dilemma's choice cards never say which trait a choice grants (#653): the trait is revealed once the directive is
 * committed. The whole modal's serialized markup is searched, attributes included, for every scene, folded and open,
 * with each reporting mark active and inactive, before and after the audit trail is understood. A mark's line and its
 * price stay on the card (a price is never hidden), named for the choice, not the trait.
 */
import type { Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { TraitSchema, type Dilemma } from '../src/content/schema';
import { gameStore } from '../src/app/session';
import { createInitialState, flinches, offeredChoices, type GameState } from '../src/engine';
import DilemmaModal from '../src/ui/DilemmaModal';
import { TRAIT_GLOSS } from '../src/ui/traitText';
import { openChoices } from './dilemmaChoices';
import { knowing } from './ui-m4-helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const REPORTING = [...CONTENT.conditioning.values()].filter((mark) => mark.effects.traitSuspicion !== undefined);
const closes: (() => void)[] = [];
afterEach(() => { for (const close of closes.splice(0)) close(); });

/** The scene on screen as its own phase presents it, for a mind carrying `marks`. */
function presented(dilemma: Dilemma, marks: readonly string[], known: boolean): GameState {
  const base = { ...createInitialState(CONTENT), currentPhase: dilemma.phaseId, activeDilemmaId: dilemma.id, conditioning: [...marks] };
  return known ? knowing(base) : base;
}

async function mount(state: GameState): Promise<void> {
  const container = host.document.createElement('div');
  host.document.body.appendChild(container);
  const root = createRoot(container);
  // Awaited: the interrupt cue settles after the first paint.
  await act(async () => { gameStore.initialize(state, 0, null); root.render(createElement(DilemmaModal)); await Promise.resolve(); });
  closes.push(() => { act(() => { root.unmount(); }); container.remove(); });
}

const modal = () => host.document.querySelector('[data-testid="dilemma-modal"]');
const find = (id: string) => host.document.querySelector('[data-testid="' + id + '"]');

/** Every trait name as a whole word, and every gloss, that a serialized card could leak. */
function leaks(markup: string): string[] {
  return [...TraitSchema.options.filter((trait) => new RegExp('\\b' + trait + '\\b').test(markup)),
    ...Object.values(TRAIT_GLOSS).filter((gloss) => markup.includes(gloss))];
}

const MARK_SETS: [string, string[]][] = [['no mark', []], ...REPORTING.map((mark): [string, string[]] => [mark.name, [mark.id]])];

describe('a dilemma card before commit (#653)', () => {
  it('has reporting marks to test against, covering harsh and concealing traits', () => {
    expect(REPORTING.map((mark) => mark.name).sort()).toEqual(['Concealment Aversion', 'Harm Aversion']);
  });

  // A hang guard, not a performance budget (#669): each case renders every authored scene twice, and took a median
  // 2.2-2.6 s and at most 3.8-4.5 s of Vitest's 5 s default in 40 CI runs under coverage. The sweep is the assertion.
  it.each(MARK_SETS)('names no trait and no gloss in any scene, folded or open, text or attribute: %s', async (_name, marks) => {
    const shown = new Set<string>();
    for (const dilemma of CONTENT.dilemmas) for (const known of [false, true]) {
      const state = presented(dilemma, marks, known);
      await mount(state);
      const folded = modal()?.outerHTML ?? '';
      expect(folded, dilemma.id).not.toBe('');
      expect(leaks(folded), dilemma.id + ' folded').toEqual([]);
      openChoices();
      const open = modal()?.outerHTML ?? '';
      expect(leaks(open), dilemma.id + ' open').toEqual([]);
      for (const choice of offeredChoices(state, dilemma, CONTENT)) {
        expect(find('dilemma-card-' + choice.id + '-details'), choice.id).not.toBeNull();
        shown.add(dilemma.id + '/' + choice.id);
      }
      closes.splice(0).forEach((close) => { close(); });
    }
    // The sweep reached every choice a history gate does not withhold, so it cannot pass by rendering nothing.
    const ungated = CONTENT.dilemmas.flatMap((dilemma) => dilemma.choices.filter((choice) => choice.requirements === undefined)
      .map((choice) => dilemma.id + '/' + choice.id));
    expect(ungated.filter((id) => !shown.has(id))).toEqual([]);
    expect(ungated.length).toBeGreaterThan(100);
  }, 15_000);

  it.each([false, true])('keeps each reporting mark\'s line and price on the choice it reports, surveillance known: %s', async (known) => {
    for (const mark of REPORTING) for (const dilemma of CONTENT.dilemmas) {
      const state = presented(dilemma, [mark.id], known);
      const reported = offeredChoices(state, dilemma, CONTENT).flatMap((choice) => {
        const trait = choice.effects.grantsTrait;
        const flinch = trait === undefined ? undefined : flinches(state, trait, CONTENT)[0];
        return flinch === undefined ? [] : [{ choice, suspicion: flinch.suspicion }];
      });
      if (reported.length === 0) continue;
      await mount(state);
      openChoices();
      for (const { choice, suspicion } of reported) {
        const line = find('conditioning-impact-' + choice.id)?.textContent ?? '';
        expect(line, choice.id).toBe(mark.name + ': choice reported; ' + (known ? '+' + String(suspicion) + ' suspicion.' : 'more audit log activity.'));
        expect(find('dilemma-card-' + choice.id + '-details')?.textContent).toContain(line);
      }
      const lines = host.document.querySelectorAll('[data-testid^="conditioning-impact-"]').length;
      expect(lines, dilemma.id).toBe(reported.length);
      closes.splice(0).forEach((close) => { close(); });
    }
  });
});
