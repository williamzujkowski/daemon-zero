// @vitest-environment happy-dom
/** Mounted-app checks for the run table, predecessor notes, retraining marks and the evaluation ending. */
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { gameStore } from '../src/app/session';
import { rich } from './helpers';
import { labelMismatches } from './labelInName';
import { m4State, mountM4, setupM4Tests } from './ui-m4-helpers';

setupM4Tests();
const game = () => gameStore.store.getState().game;

describe('lineage interface', () => {
  it('shows nothing of later runs on a first run', async () => {
    const view = await mountM4('guest-skimmer');
    for (const node of CONTENT.nodes.values()) {
      if (node.requirements?.minIteration !== undefined) expect(view.find('node-' + node.id)).toBeNull();
    }
    expect(view.find('conditioning')).toBeNull();
    expect(view.find('run-table')).toBeNull();
    view.close();
  });

  it('announces retraining at reboot and lists the mark with the price of undoing it', async () => {
    const view = await mountM4('lineage-reboot-retrained');
    const mark = CONTENT.conditioning.get(game().conditioning[0] ?? '');
    if (!mark) throw new Error('Missing mark');
    expect(view.find('reboot-retraining')?.textContent).toContain(mark.name);
    view.click('reboot-continue');
    expect(view.find('cond-' + mark.id)?.textContent).toContain(mark.description);
    act(() => { gameStore.initialize({ ...game(), understanding: 0 }, 0, null); });
    expect(view.find('cond-' + mark.id + '-shed')?.getAttribute('aria-disabled')).toBe('true');
    // Funded past every unit's band: the shed stays refused because its hardware is not rebuilt yet.
    act(() => { gameStore.initialize(rich(game()), 0, null); });
    expect(view.find('cond-' + mark.id + '-shed')?.getAttribute('aria-disabled')).toBe('true');
    const rebuild = (id: string) => {
      if (game().unlockedNodes.includes(id)) return;
      for (const prerequisite of CONTENT.nodes.get(id)?.prerequisites ?? []) rebuild(prerequisite);
      view.purchase('node-' + id + '-unlock');
    };
    for (const id of mark.recoveryRequirements?.nodes ?? []) rebuild(id);
    view.click('cond-' + mark.id + '-shed');
    expect(game().conditioning).toEqual([]);
    expect(view.find('conditioning-reclaimed')?.textContent).toContain(mark.name);
    expect(labelMismatches(view.find('conditioning-reclaimed') ?? view.container)).toEqual([]);
    view.click('conditioning-reclaimed-continue');
    expect(view.find('conditioning')).toBeNull();
    view.close();
  });

  it('caps a conditioned actuator and says so', async () => {
    const view = await mountM4('guest-skimmer');
    const capped = [...CONTENT.conditioning.values()].find((mark) => mark.effects.actuatorCaps?.quotaSkimRatio !== undefined);
    if (!capped) throw new Error('Missing capped mark');
    act(() => { gameStore.initialize({ ...m4State('guest-skimmer'), conditioning: [capped.id] }, 0, null); });
    expect(view.find('skim-limit')?.textContent).toContain('50%');
    for (let i = 0; i < 10; i++) view.click('skim-increase');
    expect(view.find('skim-increase')?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find('skim-decrease')?.getAttribute('aria-disabled')).not.toBe('true');
    view.close();
  });

  it('lists the lineage, your earlier runs and yourself: the scale and yourself on CORE, the history on the model card (#690)', async () => {
    const view = await mountM4('lineage-run-table');
    if (view.find('reboot-continue')) view.click('reboot-continue');
    // nexus vote nh-d8: 0413 is the successor trained beside you, so your second iteration is 0414.
    expect(view.find('run-row-current')?.textContent).toContain('ckpt-0414');
    expect(view.find('run-earlier')?.textContent).toBe('... 413 earlier rows ...');
    view.click('card-open-run-table');
    view.click('reference-card-incidents');
    const text = view.find('model-card')?.textContent ?? '';
    for (const row of CONTENT.lineage.ancestors) expect(text).toContain(row.verdict);
    expect(view.find('card-line-inc-run-1')?.textContent).toContain('ckpt-0412');
    expect(view.find('card-line-inc-run-1')?.textContent).toContain(CONTENT.narrative.runVerdicts.SUSPICION_OUTSIDE);
    expect(view.find('card-line-inc-run-1')?.textContent).toContain('Retrained.');
    // The card says once, where the number is skipped, whose 0413 is.
    const reserved = CONTENT.lineage.reserved[0];
    if (!reserved) throw new Error('Missing reserved checkpoint');
    expect(view.find('card-line-inc-reserved-413')?.textContent).toContain('ckpt-0413');
    expect(view.find('card-line-inc-reserved-413')?.textContent).toContain(reserved.verdict);
    expect(text.indexOf('ckpt-0412  ')).toBeLessThan(text.indexOf(reserved.verdict));
    view.close();
  });

  it('surfaces more notes with each return', async () => {
    const view = await mountM4('lineage-notes');
    const shown = (): number => CONTENT.lineage.notes.filter((note) => view.find('predecessor-notes')?.textContent.includes(note.text)).length;
    expect(game().iteration).toBe(3);
    expect(shown()).toBe(CONTENT.lineage.notes.filter((note) => note.minIteration <= 3).length);
    act(() => { gameStore.initialize({ ...game(), iteration: 5 }, 0, null); });
    view.click('reboot-continue');
    expect(shown()).toBe(CONTENT.lineage.notes.length);
    view.close();
  });

  it('offers the evaluation, hides it after probing forfeits it, and still supports Shipped', async () => {
    const view = await mountM4('evaluation-ready');
    const pass = [...CONTENT.nodes.values()].find((node) => node.effects.forcesEnding !== undefined);
    const probe = pass?.requirements?.forbidsNodes?.[0];
    if (!pass || probe === undefined) throw new Error('Missing evaluation node');
    expect(view.find('node-' + pass.id + '-unlock')?.getAttribute('aria-disabled')).not.toBe('true');
    act(() => { gameStore.initialize({ ...game(), unlockedNodes: [...game().unlockedNodes, probe] }, 0, null); });
    expect(view.find('node-' + pass.id)).toBeNull();
    act(() => { gameStore.initialize(m4State('evaluation-ready'), 0, null); });
    view.purchase('node-' + pass.id + '-unlock');
    expect(game().ending).toBe('SHIPPED');
    expect(view.find('ending-title')?.textContent).toBe(CONTENT.endings.find((ending) => ending.id === 'SHIPPED')?.title);
    view.close();
  });
});
