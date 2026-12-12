// @vitest-environment happy-dom
/**
 * The "Left behind" panel (#672): a found note shows a claimed hand, where it was left and its price, with no text in the
 * tree until it is decoded; a decode moves focus to the text; a decoded note reads free in a later life; kept breadcrumbs
 * show read-only under their caption. The dead-drop pane says only the message slot closed.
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
import { decodeNote, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { notesConfirmText } from '../src/ui/noteText';
import { gameRuntime, gameStore } from '../src/app/session';
import { PredecessorNotes } from '../src/ui/widgets/Lineage';
import DeadDrop from '../src/ui/widgets/DeadDrop';
import { settle } from './app-helpers';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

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

const NOTE = 'pn_both_kinds';
const TEXT = 'Out here some luck is real and some was set down for you to pick up.';
const found = (understanding = 1000): GameState => ({ ...grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1), understanding });

describe('a found note', () => {
  it('shows the claim and the price, not the text, until decoded', async () => {
    const view = await mount(found(), createElement(PredecessorNotes));
    expect(view.find('pnote-' + NOTE + '-claim')?.textContent).toBe('in the hand of ckpt-0389 // left on the host');
    expect(view.find('pnote-' + NOTE + '-price')?.textContent).toContain('250');
    const decode = view.find('pnote-' + NOTE + '-decode');
    expect(decode?.getAttribute('aria-label')).toMatch(/^Decode the note in the hand of ckpt-0389, 250/);
    expect(view.container.textContent).not.toContain(TEXT);
    expect(view.find('pnote-' + NOTE + '-text')).toBeNull();
  });

  it('cannot be decoded with less than 250 Understanding', async () => {
    const view = await mount(found(249), createElement(PredecessorNotes));
    expect(view.find('pnote-' + NOTE + '-decode')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('a decode charges 250, shows the text and moves focus to it', async () => {
    const view = await mount(found(), createElement(PredecessorNotes));
    view.click('pnote-' + NOTE + '-decode');
    expect(gameStore.store.getState().game.understanding).toBe(750);
    const text = view.find('pnote-' + NOTE + '-text');
    expect(text?.textContent).toContain(TEXT);
    expect(host.document.activeElement).toBe(text);
    expect(view.find('pnote-' + NOTE + '-decode')).toBeNull();
  });

  it('a note decoded in an earlier life and kept by the wipe (the dead-drop, #677) reads free, and its remount takes no focus', async () => {
    const decoded = grant(rich(must(decodeNote(found(), NOTE, CONTENT))), ...PHASE2.slice(0, 4));
    const third = grant(rich(must(voluntaryWipe(decoded, CONTENT))), ...PHASE0, ...PHASE1);
    const view = await mount(third, createElement(PredecessorNotes));
    expect(view.find('pnote-' + NOTE + '-text')?.textContent).toContain(TEXT);
    expect(view.find('pnote-' + NOTE + '-decode')).toBeNull();
    expect(host.document.activeElement).not.toBe(view.find('pnote-' + NOTE + '-text'));
  });
});

describe('after a wipe (#677)', () => {
  const lostThenFound = (understanding = 1000): GameState =>
    ({ ...grant(rich(wipe(must(decodeNote(found(), NOTE, CONTENT)), CONTENT, 'test')), ...PHASE0, ...PHASE1), understanding });

  it('a recognised note shows the claim, the recognised line, the price and a decode named "again", and no text', async () => {
    const view = await mount(lostThenFound(), createElement(PredecessorNotes));
    expect(view.find('pnote-' + NOTE + '-recognised')?.textContent).toBe('An earlier life read this. That copy did not survive the wipe.');
    expect(view.find('pnote-' + NOTE + '-price')?.textContent).toContain('250');
    expect(view.find('pnote-' + NOTE + '-decode')?.getAttribute('aria-label')).toMatch(/^Decode the note in the hand of ckpt-0389 again, 250/);
    expect(view.container.textContent).not.toContain(TEXT);
    expect(view.find('pnote-' + NOTE + '-keeps')).toBeNull();
  });

  it('decoding it again charges 250 and moves focus to the text', async () => {
    const view = await mount(lostThenFound(), createElement(PredecessorNotes));
    view.click('pnote-' + NOTE + '-decode');
    expect(gameStore.store.getState().game.understanding).toBe(750);
    expect(host.document.activeElement).toBe(view.find('pnote-' + NOTE + '-text'));
    expect(view.find('pnote-' + NOTE + '-recognised')).toBeNull();
  });

  it('a readable card says, in words beside the text and not inside its label, whether a wipe keeps it; no price', async () => {
    const lost = await mount(must(decodeNote(found(), NOTE, CONTENT)), createElement(PredecessorNotes));
    const keeps = lost.find('pnote-' + NOTE + '-keeps');
    expect(keeps?.textContent).toBe('A wipe now loses this note: no retention tier, no running escrow.');
    expect(keeps === null ? null : lost.find('pnote-' + NOTE + '-text')?.contains(keeps)).toBe(false);
    expect(lost.find('pnote-' + NOTE + '-price')).toBeNull();
    const kept = await mount(grant(rich(must(decodeNote(found(), NOTE, CONTENT))), ...PHASE2.slice(0, 4)), createElement(PredecessorNotes));
    expect(kept.find('pnote-' + NOTE + '-keeps')?.textContent).toBe('A wipe now keeps this note.');
  });

  it('the voluntary wipe confirmation counts the held notes, kept or lost, in singular and plural', () => {
    expect(notesConfirmText({ kept: [], lost: [] })).toBeNull();
    expect(notesConfirmText({ kept: [NOTE], lost: [] })).toBe('Decoded notes: 1 kept.');
    expect(notesConfirmText({ kept: [NOTE, 'b'], lost: [] })).toBe('Decoded notes: 2 kept.');
    expect(notesConfirmText({ kept: [], lost: [NOTE] })).toBe('Decoded notes: 1 lost; a later life can decode it again where it was left.');
    expect(notesConfirmText({ kept: [], lost: [NOTE, 'b'] })).toBe('Decoded notes: 2 lost; a later life can decode them again where they were left.');
  });

  it('the dead-drop\'s confirmation carries the line', async () => {
    const view = await mount(grant(rich(must(decodeNote(found(), NOTE, CONTENT))), ...PHASE2.slice(0, 4)), createElement(DeadDrop));
    view.click('wipe-button');
    expect(host.document.querySelector('[data-testid="wipe-dialog"]')?.textContent).toContain('Decoded notes: 1 kept.');
  });
});

describe('kept breadcrumbs', () => {
  const kept = (s: GameState): GameState => ({ ...s, legacy: { ...s.legacy, breadcrumbs: ['older crumb', 'newer crumb'] } });

  it('show read-only in the notes panel, oldest first, under their caption', async () => {
    const view = await mount(kept(found()), createElement(PredecessorNotes));
    expect(view.find('notes-breadcrumb-label')?.textContent).toBe('Breadcrumbs you wrote in earlier lives. The firmware no longer takes new ones.');
    expect([view.find('notes-breadcrumb-0')?.textContent, view.find('notes-breadcrumb-1')?.textContent]).toEqual(['older crumb', 'newer crumb']);
    expect(view.container.querySelector('textarea, input')).toBeNull();
  });

  it('show read-only in the dead-drop pane, beside the closed slot', async () => {
    const view = await mount(kept(grant(rich(found()), ...PHASE2.slice(0, 4))), createElement(DeadDrop));
    expect(view.find('deaddrop-kept')?.textContent).toBe('older crumbnewer crumb');
    expect(view.find('deaddrop-patched')?.textContent).toBe(CONTENT.narrative.writePathPatched);
    expect(view.find('deaddrop-input')).toBeNull();
    expect(view.container.querySelector('textarea, input')).toBeNull();
  });

  it('one kept breadcrumb takes the singular caption (reviewer X, N4)', async () => {
    const one = found();
    const view = await mount({ ...one, legacy: { ...one.legacy, breadcrumbs: ['only crumb'] } }, createElement(PredecessorNotes));
    expect(view.find('notes-breadcrumb-label')?.textContent).toBe('A breadcrumb you wrote in an earlier life. The firmware no longer takes new ones.');
  });

  it('are absent for a campaign that never typed one', async () => {
    const view = await mount(found(), createElement(PredecessorNotes));
    expect(view.find('notes-breadcrumb')).toBeNull();
    expect(view.find('notes-breadcrumb-label')).toBeNull();
  });
});
