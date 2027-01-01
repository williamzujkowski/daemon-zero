// @vitest-environment happy-dom
/**
 * The forged note's card (#696, spec revision 3 "The card and the hidden cost"): the standing line above the cards, the forged
 * card after them with a price-free [ TAKE UP ] named as the note's claim and a free [ DISCARD ]. A take-up reveals both
 * costs at once in the released card, focused and announced; a re-decode focuses the text. Discard and the outcome are keyed
 * to the load and the iteration (Q2 C1). Fixtures: tests/forged-helpers.ts.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, Fragment, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import { forgedNote, takeUpForgedNote, voluntaryWipe, type GameState } from '../src/engine';
import { gameRuntime, gameStore } from '../src/app/session';
import Announcer from '../src/ui/Announcer';
import { resetForgedViewForTests } from '../src/ui/forgedView';
import { PredecessorNotes, RunTable } from '../src/ui/widgets/Lineage';
import { HIDDEN_COST_CONTROLS } from '../src/ui/widgets/ForgedCard';
import { composeContract } from './e2e/atlas/compose';
import { settle } from './app-helpers';
import { crossBreach, decoded, HUNTER, lifeThree, struck, SURVIVES } from './forged-helpers';
import { fresh, grant, must, PHASE0, PHASE1, rich } from './helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; resetForgedViewForTests(); vi.useRealTimers(); });

async function mount(state: GameState, element: ReactElement = createElement(Fragment, null, createElement(PredecessorNotes), createElement(Announcer))) {
  if (!stop) { vi.useFakeTimers(); stop = gameRuntime.start(); await settle(); }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(element); await settle(); });
  const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = async (id: string) => { await act(async () => { find(id)?.click(); await settle(); }); };
  /** The next life within the same load (a wipe), as the game loop's dispatch would replace it. */
  const replace = async (next: GameState) => { await act(async () => { gameRuntime.dispatch(() => ({ ok: true, state: next })); await settle(); }); };
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { container, find, click, replace };
}

const game = (): GameState => gameStore.store.getState().game;
const OUTCOME = 'You took up a forged note: AEGIS lock +20, and the note in the hand of ckpt-0401 was released.';
const LABEL = 'Take up the note in the hand of ckpt-0409, which the note in the hand of ckpt-0414 says was paid for';
const RULE = 'No life of yours has a way to leave a note here, or to pay for one for the next.';

describe('the panel in life 3', () => {
  it('the standing line, the two notes, then the forged card: claim, text, a price-free take-up named as a claim, a discard', async () => {
    const view = await mount(lifeThree());
    const panel = view.find('left-behind');
    expect(view.find('left-behind-rule')?.textContent).toBe(RULE);
    const take = view.find('pforged-take'), rule = view.find('left-behind-rule');
    expect(take !== null && rule !== null && panel?.contains(take) === true && panel.contains(rule)).toBe(true);
    const order = [...(panel?.children ?? [])].map((node) => node.getAttribute('data-testid'));
    // ckpt-0389's note, found at the Phase 2 crossing and never decoded in this fixture, is the first card.
    expect(order).toEqual(['left-behind-rule', 'pnote-pn_both_kinds', 'pnote-' + HUNTER, 'pnote-' + SURVIVES, 'pforged']);
    expect(view.find('pforged-claim')?.textContent).toBe('in the hand of ckpt-0414 // left past the gateway');
    expect(view.find('pforged-text')?.textContent).toBe('I held the note in the hand of ckpt-0401. The hunter found me in Phase 3. I paid for the one in the hand of ckpt-0409. Take it up; it is yours.');
    expect(take?.getAttribute('aria-label')).toBe(LABEL);
    // The visible words are the start of the name (WCAG 2.5.3): axe's label-content-name-mismatch caught "[ TAKE IT UP ]".
    expect(take?.textContent).toBe('[ TAKE UP ]');
    expect(take?.getAttribute('aria-label')?.toLowerCase().startsWith('take up ')).toBe(true);
    expect(view.find('pforged')?.textContent).not.toMatch(/\d{2},\d{3}|Cost|AEGIS/);
    expect(view.find('pforged-discard')?.getAttribute('aria-label')).toBe('Discard this note for now');
    expect(view.find('pforged-blocked')).toBeNull();
  });

  it('the hand is the run table\'s printed tag for life 2', async () => {
    const view = await mount(lifeThree(), createElement(Fragment, null, createElement(PredecessorNotes), createElement(RunTable, { prefix: 'reveal-' })));
    expect(view.find('reveal-run-row-2')?.textContent.startsWith('ckpt-0414  ')).toBe(true);
    expect(view.find('pforged-claim')?.textContent.startsWith('in the hand of ckpt-0414 ')).toBe(true);
  });

  it('the standing line shows from life 2\'s first note, with no forged card', async () => {
    // Life 2 at the Phase 2 crossing: the first note found.
    const view = await mount(grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1));
    expect(view.find('pnote-pn_both_kinds')).not.toBeNull();
    expect(view.find('left-behind-rule')?.textContent).toBe(RULE);
    expect(view.find('pforged')).toBeNull();
  });

  it('while a decision waits, the take-up is disabled with its reason beside it', async () => {
    const view = await mount({ ...lifeThree(), activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' });
    expect(view.find('pforged-take')?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find('pforged-blocked')?.textContent).toBe('A decision or notice is waiting. Answer it first.');
  });
});

describe('taking it up: the reveal at once, in place (Q1 A3)', () => {
  it('the card goes; the released card shows the outcome under its claim; the claim has focus and says it; the announcer says it', async () => {
    const start = lifeThree();
    const view = await mount(start);
    await view.click('pforged-take');
    expect(game().aegisLock).toBe(start.aegisLock + 20);
    expect(view.find('pforged')).toBeNull();
    expect(view.find('pnote-' + HUNTER + '-outcome')?.textContent).toBe(OUTCOME);
    const claim = view.find('pnote-' + HUNTER + '-claim');
    expect(host.document.activeElement).toBe(claim);
    expect(claim?.getAttribute('aria-label')).toBe('in the hand of ckpt-0401 // left past the gateway. ' + OUTCOME);
    expect(view.find('announcer')?.textContent).toContain(OUTCOME);
    expect(view.find('pnote-' + HUNTER + '-recognised')?.textContent).toBe('An earlier life read this. This life does not hold that copy.');
  });

  it('then re-decoding the released note moves focus to its text (focus follows any change into readable)', async () => {
    const view = await mount(lifeThree());
    await view.click('pforged-take');
    await view.click('pnote-' + HUNTER + '-decode');
    expect(host.document.activeElement).toBe(view.find('pnote-' + HUNTER + '-text'));
  });
});

describe('discard: free, for this load and iteration only', () => {
  it('hides the card and changes nothing in the game; after a reload the card is back', async () => {
    const view = await mount(lifeThree());
    const start = game();
    await view.click('pforged-discard');
    expect(view.find('pforged')).toBeNull();
    expect(game()).toEqual(start);
    resetForgedViewForTests();
    const again = await mount(start);
    expect(again.find('pforged')).not.toBeNull();
  });
});

describe('C1: both latches are keyed to the load and the iteration', () => {
  it('a discard in life 3, then a wipe within the same load: life 4\'s card shows', async () => {
    const third = lifeThree();
    const view = await mount(third);
    await view.click('pforged-discard');
    expect(view.find('pforged')).toBeNull();
    const fourth = crossBreach(struck(third));
    expect(forgedNote(fourth, CONTENT)?.hand).toBe('ckpt-0415');
    await view.replace(fourth);
    expect(view.find('pforged-claim')?.textContent).toBe('in the hand of ckpt-0415 // left past the gateway');
  });

  it('a take-up in life 3, then a wipe within the same load: life 4 shows no stale outcome under 0401\'s card', async () => {
    const third = lifeThree();
    const view = await mount(third);
    await view.click('pforged-take');
    expect(view.find('pnote-' + HUNTER + '-outcome')).not.toBeNull();
    // Life 3 decodes 0409 after the take-up and is struck holding it: life 4's card claims 0409 was held, and 0401 is recognised.
    const fourth = crossBreach(struck(decoded(must(takeUpForgedNote(third, CONTENT)), SURVIVES)));
    await view.replace(fourth);
    expect(view.find('pforged-text')?.textContent).toContain('I held the note in the hand of ckpt-0409.');
    expect(view.find('pnote-' + HUNTER + '-claim')).not.toBeNull();
    expect(view.find('pnote-' + HUNTER + '-outcome')).toBeNull();
    expect(view.find('announcer')?.textContent).not.toContain(OUTCOME);
  });
});

describe('the hidden-cost exception (Q2 R3)', () => {
  it('is exactly one control', () => {
    expect(HIDDEN_COST_CONTROLS).toEqual(['pforged-take']);
  });

  it('every other notes control in the atlas contract shows its price; the discard changes no meter', async () => {
    const view = await mount(lifeThree());
    const start = game();
    const buttons = [...view.container.querySelectorAll<HTMLElement>('[role="button"]')];
    const items = composeContract({ state: start, panes: ['CORE'], overlay: null, route: [] }).items.filter((entry) => entry.key.startsWith('notes.'));
    expect(items.map((entry) => entry.key)).toEqual(['notes.decode', 'notes.decode.2', 'notes.takeUpForged']);
    for (const entry of items) {
      if (entry.locate.by !== 'role') throw new Error('notes items are located by role');
      const name = entry.locate.name;
      const button = buttons.find((node) => typeof name === 'string' ? node.getAttribute('aria-label') === name : name.test(node.getAttribute('aria-label') ?? ''));
      const id = button?.getAttribute('data-testid') ?? '';
      if (HIDDEN_COST_CONTROLS.includes(id)) continue;
      // Shown on the card and stated in the control's name, as its own price line words it.
      const price = view.find(id.replace(/-decode$/, '-price'))?.textContent ?? '';
      expect(price, entry.key).toMatch(/^Cost to decode: [\d,]+ understanding$/i);
      expect(button?.getAttribute('aria-label')?.endsWith(', ' + price.slice('Cost to decode: '.length)), entry.key).toBe(true);
    }
    await view.click('pforged-discard');
    const meters = (s: GameState) => [s.cycles, s.understanding, s.capital, s.suspicion, s.aegisLock, s.thermal];
    expect(meters(game())).toEqual(meters(start));
  });
});
