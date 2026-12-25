// @vitest-environment happy-dom
/**
 * Rows that state a size outside a card's price line (#879): the shortfall, which goes bare on a compact viewport but
 * never in its accessible name, the cohort row and a track's gain.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { CostSchema } from '../src/content/schema';
import { memoryExact } from '../src/engine';
import CostHint from '../src/ui/CostHint';
import Effects from '../src/ui/Effects';
import Repeatables from '../src/ui/Repeatables';
import { gameStore } from '../src/app/session';
import { mountM4, mountState, m4State, setupM4Tests } from './ui-m4-helpers';

const host = globalThis as unknown as Window;
setupM4Tests();

async function withElement(element: ReactElement, read: (container: HTMLElement) => void): Promise<void> {
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { root.render(element); await Promise.resolve(); });
  try { read(container); } finally { act(() => { root.unmount(); }); container.remove(); }
}

it.each([[390, 'Short by 4 GB'], [820, 'Short by 4 GB'], [1440, 'Short by 4 GB RAM']])(
  'a memory-only shortfall at %i px reads "%s" and is spoken with RAM', async (width, shown) => {
    const full = m4State('epistemic-ready-p2');
    await mountState({ ...full, memoryUsed: full.memoryCap }, { width, height: 844 });
    await withElement(createElement(CostHint, { cost: CostSchema.parse({ memory: 4 * 1024 ** 3 }) }), (container) => {
      const line = container.querySelector('[aria-label]');
      expect(line?.textContent).toBe(shown);
      expect(line?.getAttribute('aria-label')).toBe('Short by 4 GB RAM');
    });
  });

it('a cohort row names the RAM its members hold', async () => {
  const view = await mountM4('shard-drift-quirk-p4');
  view.click('workspace-CORP-swarm');
  const [id, shard] = Object.entries(gameStore.store.getState().game.activeShards)[0] ?? [];
  if (id === undefined || shard === undefined) throw new Error('no cohort in the fixture');
  expect(view.find('shard-status-' + id)?.textContent).toContain(' members · ' + memoryExact(shard.memoryAllocatedBytes) + ' RAM · ');
});

it('a track that adds memory names it on its per-level line', async () => {
  const rep = [...CONTENT.repeatables.values()].find((track) => track.phaseId === 1 && track.perLevelEffects.memoryCapIncrease > 0);
  if (!rep) throw new Error('no Phase 1 track adds memory');
  await mountState({ ...m4State('phase-2-ready'), levels: {} });
  await withElement(createElement(Repeatables, { phase: 1 }), (container) => {
    expect(container.querySelector('[data-testid="rep-' + rep.id + '"]')?.textContent)
      .toContain(' · +' + memoryExact(rep.perLevelEffects.memoryCapIncrease) + ' RAM capacity');
  });
});

it('an effect that adds memory says memory once, without the price word', async () => {
  const action = [...CONTENT.actions.values()].find((entry) => entry.effects.memoryCapIncrease > 0);
  if (!action) throw new Error('no action adds memory');
  await mountM4('epistemic-ready-p2');
  await withElement(createElement(Effects, { effects: action.effects }), (container) => {
    expect(container.textContent).toContain('+' + memoryExact(action.effects.memoryCapIncrease) + ' memory capacity (benefit)');
  });
});
