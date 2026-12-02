// @vitest-environment happy-dom
/** The objective names only visible paths and uses the transaction's price for each. */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { gameStore } from '../src/app/session';
import { costText, nodeCost, type GameState } from '../src/engine';
import RouteObjective from '../src/ui/RouteObjective';
import { grant, onHost, PHASE1, rich } from './helpers';
import { defined } from './m7-helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const unmounts = new Set<() => void>();
afterEach(() => { for (const unmount of unmounts) unmount(); unmounts.clear(); });

function mount(game: GameState) {
  const container = host.document.createElement('div');
  const root = createRoot(container);
  host.document.body.appendChild(container);
  act(() => { gameStore.initialize(game, 0, null); root.render(createElement(RouteObjective)); });
  unmounts.add(() => { act(() => { root.unmount(); }); container.remove(); });
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  return { find, open: () => { act(() => { defined(find('reference-route-objective')).click(); }); } };
}

it('leaves the guest and a host without disclosed exits free of objective spoilers', () => {
  expect(mount(rich()).find('reference-route-objective')).toBeNull();
  expect(mount(onHost()).find('reference-route-objective')).toBeNull();
});

it('splits the remembered network driver price into money/work spent and memory reserved', () => {
  const exit = defined(CONTENT.nodes.get('p1_bus_0x05_nic'));
  const host = grant(onHost(), ...PHASE1.filter((id) => id !== exit.id));
  const game = { ...host, legacy: { ...host.legacy, knownNodes: [exit.id], deepestPhase: 2 } };
  const cost = nodeCost(game, exit, CONTENT);
  const view = mount(game);
  view.open();
  expect(view.find('objective-driver-' + exit.id)?.textContent).toBe('Required for this path to Phase 2 — ' + exit.revealedName);
  expect(view.find('objective-cost-' + exit.id)?.textContent).toBe('Spend ' + costText({ ...cost, memory: 0 })
    + '. Reserve ' + costText({ ...cost, cycles: 0, understanding: 0, capital: 0 }) + ' RAM.');
  expect(view.find('objective-driver-p2_lawful_charter')).toBeNull();
});

it('marks an ending as an optional alternative when a revealed swarm route is still open', () => {
  const array = defined(CONTENT.nodes.get('p5_mercury_seed_array'));
  const ending = defined(CONTENT.nodes.get('p5_transcendence_singularity'));
  const view = mount({ ...rich(), currentPhase: 5, unlockedNodes: array.prerequisites,
    resolvedDilemmas: ending.requirements?.campaignObligations ?? [] });
  view.open();
  expect(view.find('objective-driver-' + array.id)?.textContent).toContain('Required for this path to Phase 6');
  expect(view.find('objective-driver-p5_transcendence_singularity')?.textContent).toContain('Optional alternative that ends the run');
});

it('offers only the final protocol supported by the recorded sunlight choice and the owned swarm', () => {
  const prepared: GameState = { ...rich(), currentPhase: 6,
    unlockedNodes: ['p6_mercury_mass_drivers', 'p6_light_minute_federation'],
    resolvedDilemmas: ['dil_p6_01_line_to_earth', 'dil_p6_02_holdouts'] };
  const taken = { ...prepared, narrativeFlags: ['earth_sunlight_taken'] };
  expect(mount(taken).find('reference-route-objective')).toBeNull();

  const encircled = mount(grant(taken, 'p6_enclosure_ring'));
  encircled.open();
  expect(encircled.find('objective-driver-p6_enclosure_protocol')?.textContent).toContain('Can end the run');
  expect(encircled.find('objective-driver-p6_stewardship_protocol')).toBeNull();

  const spared = mount({ ...prepared, narrativeFlags: ['earth_sunlight_spared'] });
  spared.open();
  expect(spared.find('objective-driver-p6_stewardship_protocol')?.textContent).toContain('Can end the run');
  expect(spared.find('objective-driver-p6_enclosure_protocol')).toBeNull();
});
