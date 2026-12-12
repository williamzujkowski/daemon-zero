/**
 * #672 at the app seam: Start Fresh clears the read-only breadcrumb archive and the campaign's decoded notes, which every
 * wipe keeps. FIXTURE: the archive is stated on a played save (only the v44 step writes one).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../src/content';
import { decodeNote, voluntaryWipe } from '../src/engine';
import { systemClock } from '../src/app/clock';
import { startFresh } from '../src/app/newRun';
import { gameRuntime, gameStore } from '../src/app/session';
import { settle } from './app-helpers';
import { fresh, grant, must, PHASE0, PHASE1, rich } from './helpers';

const storage = vi.hoisted(() => ({ values: new Map<string, string>() }));
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.values.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.values.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
let release: (() => void) | undefined;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(systemClock, 'monotonic').mockImplementation(() => 0);
  release = gameRuntime.start(); await settle();
});
afterEach(() => { release?.(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('Start Fresh', () => {
  it('clears the kept breadcrumbs and the decoded notes', () => {
    const played = must(decodeNote(grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1), 'pn_both_kinds', CONTENT));
    gameStore.initialize({ ...played, legacy: { ...played.legacy, breadcrumbs: ['an earlier life'] } }, 0, null);
    expect(gameStore.store.getState().game.campaign.predecessorNotes).toHaveLength(1);
    expect(startFresh().ok).toBe(true);
    const game = gameStore.store.getState().game;
    expect(game.legacy.breadcrumbs).toEqual([]);
    expect(game.campaign.predecessorNotes).toEqual([]);
  });

  it('clears a record a wipe left unheld (#677), as it clears a held one', () => {
    const decoded = must(decodeNote(grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1), 'pn_both_kinds', CONTENT));
    const lost = must(voluntaryWipe(decoded, CONTENT));
    gameStore.initialize(lost, 0, null);
    expect(gameStore.store.getState().game.campaign.predecessorNotes).toEqual([{ id: 'pn_both_kinds', iteration: 2, held: false, answer: null }]);
    expect(startFresh().ok).toBe(true);
    expect(gameStore.store.getState().game.campaign.predecessorNotes).toEqual([]);
  });
});
