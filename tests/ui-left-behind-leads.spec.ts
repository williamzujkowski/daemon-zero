// @vitest-environment happy-dom
/**
 * The "Left behind" panel at the Phase 3 crossing (#682, slice 02a): two sealed cards with subjects; a decode opens a lead
 * named on the readable card ("Opens:"); while the shared place rule blocks a decode, DECODE keeps its name, is disabled and
 * a visible sibling line says why, and only then; an unblocked card at a place where a note is held says which it releases.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import { decodeNote, performAction, voluntaryWipe, type GameState } from '../src/engine';
import { gameRuntime, gameStore } from '../src/app/session';
import { PredecessorNotes } from '../src/ui/widgets/Lineage';
import { settle } from './app-helpers';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, PHASE3, rich } from './helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); });

async function mount(state: GameState, element: ReactElement) {
  if (!stop) { vi.useFakeTimers(); stop = gameRuntime.start(); await settle(); }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(element); await settle(); });
  const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = (id: string) => { act(() => { find(id)?.click(); }); };
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { container, find, click };
}

const HUNTER = 'pnote-pn_past_the_hunter';
const SURVIVES = 'pnote-pn_what_survives';
const PLACE_USED = 'This life has decoded a note left here. Another life can decode this one.';
/** Life `iteration` at the firewall breach, funded, with this much Understanding. */
function atBreach(iteration: number, understanding = 200_000): GameState {
  let s = fresh();
  for (let i = 1; i < iteration; i++) s = must(voluntaryWipe(s, CONTENT));
  return { ...grant(rich(s), ...PHASE0, ...PHASE1, ...PHASE2), understanding };
}
const LEAD_NAMES = ['Withdrawn Peering', 'Dead Peering', 'Cold Volumes', 'Unbilled Cold'];

describe('two sealed cards at the Phase 3 crossing', () => {
  it('each shows its hand, subject and price, no text, no lead name and no blocked line', async () => {
    const view = await mount(atBreach(2), createElement(PredecessorNotes));
    expect(view.find(HUNTER + '-claim')?.textContent).toBe('in the hand of ckpt-0401 // left past the gateway');
    expect(view.find(HUNTER + '-subject')?.textContent).toBe('about getting past the hunter');
    expect(view.find(SURVIVES + '-subject')?.textContent).toBe('about what survives the end');
    expect(view.find(SURVIVES + '-decode')?.getAttribute('aria-label')).toBe('Decode the note in the hand of ckpt-0409, 75,000 understanding');
    for (const card of [HUNTER, SURVIVES]) {
      expect(view.find(card + '-text')).toBeNull();
      expect(view.find(card + '-blocked')).toBeNull();
      expect(view.find(card + '-releases')).toBeNull();
    }
    for (const name of LEAD_NAMES) expect(view.container.textContent).not.toContain(name);
  });

  it('decoding 0401 moves focus to its text and names what it opens beside it; 0409 keeps its name, is disabled and says why', async () => {
    const view = await mount(atBreach(2), createElement(PredecessorNotes));
    view.click(HUNTER + '-decode');
    const text = view.find(HUNTER + '-text');
    expect(host.document.activeElement).toBe(text);
    const opens = view.find(HUNTER + '-opens');
    expect(opens?.textContent).toBe('Opens: ROUTE_TABLE // Withdrawn Peering Session');
    // A sibling of the labelled text view, so a screen reader hears it, as the keeps line is.
    expect(opens !== null && text?.contains(opens)).toBe(false);
    expect(opens?.parentElement).toBe(text?.parentElement);
    const decode = view.find(SURVIVES + '-decode');
    expect(decode?.getAttribute('aria-label')).toBe('Decode the note in the hand of ckpt-0409, 75,000 understanding');
    expect(decode?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find(SURVIVES + '-blocked')?.textContent).toBe(PLACE_USED);
  });

  it('a merely unaffordable decode is disabled with no blocked line', async () => {
    const view = await mount(atBreach(2, 10), createElement(PredecessorNotes));
    expect(view.find(HUNTER + '-decode')?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find(HUNTER + '-blocked')).toBeNull();
  });
});

describe('a later life at forest_edge', () => {
  it('holding 0401, the 0409 card says it releases 0401, and decoding it does', async () => {
    const third = { ...grant(rich(must(voluntaryWipe(must(decodeNote(atBreach(2), 'pn_past_the_hunter', CONTENT)), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2), understanding: 200_000 };
    const view = await mount(third, createElement(PredecessorNotes));
    expect(view.find(SURVIVES + '-releases')?.textContent).toBe('Decoding this releases the note in the hand of ckpt-0401.');
    expect(view.find(SURVIVES + '-blocked')).toBeNull();
    view.click(SURVIVES + '-decode');
    expect(gameStore.store.getState().game.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id)).toEqual(['pn_what_survives']);
    expect(view.find(HUNTER + '-blocked')?.textContent).toBe(PLACE_USED);
  });

  it('having built 0409\'s lead, 0401 is blocked with the lead-built line naming the held hand', async () => {
    const third = grant({ ...grant(rich(must(voluntaryWipe(must(decodeNote(atBreach(2), 'pn_what_survives', CONTENT)), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2), understanding: 200_000 }, 'p3_lead_cold_volumes');
    const view = await mount({ ...third, understanding: 200_000 }, createElement(PredecessorNotes));
    expect(view.find(HUNTER + '-decode')?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find(HUNTER + '-blocked')?.textContent).toBe('You built what the note in the hand of ckpt-0409 opened. A life that has not built it can decode this one.');
    expect(view.find(HUNTER + '-releases')).toBeNull();
  });
});

describe('a later life at corporate_floor (#713)', () => {
  it('having used 0405\'s contract, 0411 is blocked with the lead-used line naming the held hand', async () => {
    const life2 = grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2, ...PHASE3);
    const third = grant(rich(must(voluntaryWipe(must(decodeNote(life2, 'pn_paid_work', CONTENT)), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2, ...PHASE3);
    const used = must(performAction(third, 'act_lead_standing_contract', CONTENT));
    const view = await mount({ ...used, understanding: 1_000_000 }, createElement(PredecessorNotes));
    expect(view.find('pnote-pn_marked_done-decode')?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find('pnote-pn_marked_done-blocked')?.textContent).toBe('You used what the note in the hand of ckpt-0405 opened. A life that has not used it can decode this one.');
    expect(view.find('pnote-pn_marked_done-releases')).toBeNull();
  });
});
