// @vitest-environment happy-dom
/** Workspaces organize access without mutating purchases or concealing urgent states. */
import { act } from 'react';
import { expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { computeRates, tick } from '../src/engine';
import { gameStore } from '../src/app/session';
import { host, m4State, mountM4, setupM4Tests } from './ui-m4-helpers';
setupM4Tests();

it('opens current-phase work on mobile and follows phase changes without overriding manual navigation', async () => {
  const view = await mountM4('wild-shard-encounter-p3');
  act(() => {
    Object.defineProperty(host.document.documentElement, 'clientWidth', { configurable: true, value: 390 });
    Object.defineProperty(host.document.documentElement, 'clientHeight', { configurable: true, value: 844 });
    host.dispatchEvent(new host.Event('resize'));
  });
  expect(view.find('tab-NETWORK')?.getAttribute('aria-selected')).toBe('true');
  expect(view.find('workspace-NETWORK-work')?.getAttribute('aria-selected')).toBe('true');
  view.click('tab-CORE');
  act(() => { gameStore.step(.1); });
  expect(view.find('tab-CORE')?.getAttribute('aria-selected')).toBe('true');
  act(() => { gameStore.initialize(m4State('phase5-midgame'), 0, null); });
  expect(view.find('tab-CORP')?.getAttribute('aria-selected')).toBe('true');
  expect(view.find('workspace-CORP-work')?.getAttribute('aria-selected')).toBe('true');
  const before = gameStore.store.getState().game;
  // The phone tier opens history from the utility menu: the band it used to carry set a
  // 57px floor from its 44px tap target that the first purchase could not afford
  // (vote: menu-route-drops-the-band, 6 of 6 selecting).
  view.click('menu-open');
  view.click('menu-kernel');
  expect(view.find('menu-kernel-log')).not.toBeNull();
  view.click('menu-close');
  expect(view.find('menu-kernel-log')).toBeNull();
  expect(gameStore.store.getState().game).toBe(before);
});

it('keeps a pending signal discoverable from work and other management sections', async () => {
  const view = await mountM4('wild-shard-encounter-p3');
  expect(view.find('wild-encounter')).toBeNull();
  expect(view.find('wild-signal-notice')).not.toBeNull();
  view.click('wild-signal-notice');
  expect(view.find('wild-encounter')).not.toBeNull();
  expect(view.find('wild-signal-notice')).toBeNull();
  view.click('workspace-NETWORK-operations');
  expect(view.find('wild-signal-notice')).not.toBeNull();
  expect(view.find('epistemic-panel')).not.toBeNull();
  expect(view.find('swarm-panel')).toBeNull();
  const before = gameStore.store.getState().game;
  view.click('workspace-NETWORK-work');
  expect(gameStore.store.getState().game).toBe(before);
  expect(computeRates(gameStore.store.getState().game, CONTENT)).toEqual(computeRates(before, CONTENT));
});

it('keeps the review affordance whole while the signal name gives way (#162)', async () => {
  // Layout is not computed here, so this pins the rule that produces it: the name is the
  // only element allowed to shrink. When [ REVIEW ] could shrink too it wrapped onto three
  // lines at 360 and the notice stood 88px tall; the size matrix pins the measured result.
  const view = await mountM4('wild-shard-encounter-p3');
  const review = view.find('wild-signal-review');
  expect(review?.textContent).toBe('[ REVIEW ]');
  expect(review?.style.flexShrink).toBe('0');
  const name = review?.previousElementSibling as { style: { flexShrink: string }; textContent: string } | null | undefined;
  expect(name?.textContent).toContain('SIGNAL PENDING // ');
  expect(name?.style.flexShrink).toBe('1');
  // The control's visible text still carries its whole accessible label prefix.
  expect(view.find('wild-signal-notice')?.textContent).toMatch(/^SIGNAL PENDING \/\/ .+\[ REVIEW \]$/);
});

it('keeps the insolvency warning while switching workspace slots, not just areas (#125)', async () => {
  // It used to render inside the CORP workspace block, so CORE, SENSORS and NETWORK
  // showed no warning at all while the run was ending.
  const view = await mountM4('corporate-insolvent');
  expect(view.find('insolvency-warning')).not.toBeNull();
  for (const slot of ['CORE', 'SENSORS', 'NETWORK', 'CORP']) {
    const tab = view.find('tab-' + slot);
    if (tab === null) continue;
    view.click('tab-' + slot);
    expect(view.find('insolvency-warning'), 'warning missing on ' + slot).not.toBeNull();
  }
  view.close();
});

it('keeps insolvency warnings visible while switching between purchases, finance and payroll', async () => {
  const view = await mountM4('corporate-insolvent');
  for (const area of ['work', 'finance', 'payroll', 'operations', 'swarm']) {
    view.click('workspace-CORP-' + area);
    expect(view.find('insolvency-warning')).not.toBeNull();
    expect(view.find('corp-capital') !== null).toBe(area === 'finance');
  }
  expect(view.find('kernel-size-toggle')?.getAttribute('aria-expanded')).toBe('false');
  view.click('kernel-size-toggle');
  expect(view.find('kernel-history')).not.toBeNull();
});

it('opens Phase 4 with every earlier phase\'s upgrades folded, their cards unmounted (#652)', async () => {
  // Reported from a live run: Phase 1 cards above Phase 4 work. That run's player opens every collapsed reference
  // panel it meets (tests/e2e/live/player.ts, COLLAPSED); a fold nobody pressed is closed.
  const view = await mountM4('victory-ready');
  const game = gameStore.store.getState().game;
  expect(game.currentPhase).toBe(4);
  const folds = [...view.container.querySelectorAll('[data-testid^="reference-older-upgrades-"]')];
  expect(folds.length).toBeGreaterThan(0);
  expect(folds.map((fold) => fold.getAttribute('aria-expanded'))).toEqual(folds.map(() => 'false'));
  expect(folds.every((fold) => fold.textContent.startsWith('[ + ] Earlier upgrades // '))).toBe(true);
  const earlier = [...CONTENT.repeatables.values()].filter((rep) => rep.kind === 'UPGRADE' && rep.phaseId < game.currentPhase);
  expect(earlier.filter((rep) => view.find('rep-' + rep.id) !== null).map((rep) => rep.id)).toEqual([]);
});

it('folds older upgrades but keeps them buyable with their effects intact', async () => {
  const view = await mountM4('phase5-midgame');
  const rep = [...CONTENT.repeatables.values()].find((r) => r.kind === 'UPGRADE' && r.phaseId === 4);
  if (!rep) throw new Error('Missing earlier infrastructure');
  const game = gameStore.store.getState().game;
  act(() => { gameStore.initialize({ ...game, levels: { ...game.levels, [rep.id]: 0 } }, 0, null); });
  expect(view.find('rep-' + rep.id)).toBeNull();
  view.click('reference-older-upgrades-4');
  expect(view.find('rep-' + rep.id)).not.toBeNull();
  view.click('rep-' + rep.id + '-buy');
  expect(gameStore.store.getState().game.levels[rep.id]).toBe(1);
  const purchased = gameStore.store.getState().game;
  view.click('reference-older-upgrades-4');
  expect(view.find('rep-' + rep.id)).toBeNull();
  act(() => { gameStore.step(.1); });
  expect(computeRates(gameStore.store.getState().game, CONTENT)).toEqual(computeRates(tick(purchased, .1, CONTENT), CONTENT));
});
