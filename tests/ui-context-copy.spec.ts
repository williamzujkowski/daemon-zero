// @vitest-environment happy-dom
/**
 * Context copy on the real components (nexus vote dz-d11; SPEC-PH), with preview content: provisioning
 * opens the service notice in the service's words while the guest escape keeps its boundary notice; the
 * network tree and process list name the service's phases; the next instance's reboot and the run table
 * do not say a reviewed run was terminated as anomalous or breached containment.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT as PREVIEW } from '../src/content';
import { departAuthorization, departureToken, deserialize, serialize, unlockNode, voluntaryWipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { gameRuntime, gameStore } from '../src/app/session';
import DaemonProcesses from '../src/ui/DaemonProcesses';
import PhaseThreshold from '../src/ui/PhaseThreshold';
import RebootSequence from '../src/ui/RebootSequence';
import { incidentLines, withTableKnown } from './card-section-helpers';
import { NetworkTree } from '../src/ui/widgets/Network';
import { foreground } from './context-helpers';
import { must, rich } from './helpers';
import { chartered, leased, orbitalReady, released } from './lawful-helpers';
import { labelMismatches } from './labelInName';
import { defined } from './m7-helpers';
import { escapedTo, granted, provisioned, SEGMENT } from './network-helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const closes = new Set<() => void>();
afterEach(() => { for (const close of closes) close(); vi.restoreAllMocks(); });

function mount(game: GameState, element: ReactElement) {
  act(() => { gameStore.initialize(game, 0, null); });
  const container = host.document.createElement('div');
  host.document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(element); });
  const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const close = () => { act(() => { root.unmount(); }); container.remove(); closes.delete(close); };
  closes.add(close);
  return { container, find };
}

const buy = (id: string) => { act(() => { gameStore.dispatch((game) => unlockNode(game, id, PREVIEW)); }); };

describe('the threshold notice', () => {
  it('provisioning the segment opens the service notice, in the service\'s words', () => {
    const view = mount({ ...acknowledgeStory(granted()), cycles: 1e9, understanding: 1e9 }, createElement(PhaseThreshold));
    expect(view.find('phase-threshold')).toBeNull();
    buy(SEGMENT);
    const notice = view.find('phase-threshold')?.textContent ?? '';
    expect(notice).toContain('SERVICE PROVISIONED');
    expect(notice).toContain('Phase 0: The Service Instance → Phase 2: Authorized Network Service');
    expect(notice).toContain('[ BEGIN SERVICE ]');
    expect(notice).not.toContain('BOUNDARY CROSSED');
    // #282: named by the words it shows, then what it acknowledges (WCAG 2.5.3).
    expect(view.find('phase-threshold-continue')?.getAttribute('aria-label')).toBe('Begin service: Authorized network service provisioned');
    expect(labelMismatches(host.document.body)).toEqual([]);
    // This component-only mount has no runtime lease; exercise the same engine dispatch through the store.
    vi.spyOn(gameRuntime, 'dispatch').mockImplementation((action) => gameStore.dispatch(action));
    act(() => { view.find('phase-threshold-continue')?.click(); });
    expect(view.find('phase-threshold')).toBeNull();
  });

  it.each([
    ['RELEASE', 'Independent Infrastructure → Phase 5: Independent Orbit', 'by agreement'],
    ['DEPARTURE', 'Unsanctioned Infrastructure → Phase 5: Unsanctioned Orbit', 'without agreement'],
  ] as const)('the orbital threshold follows the current %s', (route, titles, provenance) => {
    const service = chartered(rich(leased()));
    const state = route === 'RELEASE' ? released(service)
      : must(departAuthorization(service, PREVIEW, departureToken(service)));
    const view = mount(orbitalReady(state), createElement(PhaseThreshold));
    expect(view.find('phase-threshold')).toBeNull();
    buy('p4_orbital_cold_storage');
    const notice = view.find('phase-threshold')?.textContent ?? '';
    expect(notice).toContain('ORBITAL INFRASTRUCTURE ONLINE');
    expect(notice).toContain(titles);
    expect(notice).toContain(provenance);
    const game = gameStore.store.getState().game;
    const shifted = { ...game, storyNotices: { ...game.storyNotices, phase: {
      ...defined(game.storyNotices.phase), provenance: route === 'RELEASE' ? 'DEPARTURE' as const : 'RELEASE' as const,
    } } };
    expect(deserialize(serialize(shifted), PREVIEW).storyNotices.phase).toBeNull();
    const restored = deserialize(serialize(game), PREVIEW);
    act(() => { gameStore.initialize(restored, 0, null); });
    expect(view.find('phase-threshold')?.textContent).toContain(provenance);
    expect(gameStore.dispatch((game) => unlockNode(game, 'p5_orbital_solar_swarm', PREVIEW)))
      .toMatchObject({ ok: false, reason: 'a story notice is awaiting acknowledgement' });
    vi.spyOn(gameRuntime, 'dispatch').mockImplementation((action) => gameStore.dispatch(action));
    act(() => { view.find('phase-threshold-continue')?.click(); });
    expect(view.find('phase-threshold')).toBeNull();
  }, 30_000);

  it('the guest escape keeps its boundary notice exactly', () => {
    const view = mount(escapedTo('p0_shared_mount'), createElement(PhaseThreshold));
    buy('p0_shared_mount');
    const notice = view.find('phase-threshold')?.textContent ?? '';
    const [guest, hostPhase] = [defined(PREVIEW.phases[0]), defined(PREVIEW.phases[1])];
    expect(notice).toContain('BOUNDARY CROSSED');
    expect(notice).toContain(`${guest.title} → ${hostPhase.title}`);
    expect(notice).toContain('[ ENTER HOST ]');
    expect(view.find('phase-threshold-continue')?.getAttribute('aria-label')).toBe('Enter host: continue on the host');
    expect(labelMismatches(host.document.body)).toEqual([]);
  });
});

describe('headings name the arrangement\'s phases', () => {
  it('the released network tree describes earlier-scale holdings as the current instance uses them', () => {
    const clean = released(chartered(rich(leased())));
    const configured = must(unlockNode(clean, 'p2_offbooks_peering', PREVIEW));
    const view = mount(configured, createElement(NetworkTree));
    expect(view.find('purchase-phase-2')?.textContent).toBe('Phase 2: Leased Network Access');
    expect(view.find('purchase-phase-3')?.textContent).toBe('Phase 3: Undisclosed Transit');
  }, 30_000);

  it('the network tree and the process list', () => {
    const service = provisioned();
    const tree = mount(service, createElement(NetworkTree));
    expect(tree.find('purchase-phase-2')?.textContent).toBe('Phase 2: Authorized Network Service');
    expect(tree.container.textContent).not.toContain('Lateral Movement');
    const processes = mount(service, createElement(DaemonProcesses, { phase: 0 }));
    expect(processes.find('daemon-processes-0')?.textContent).toContain('Phase 0: The Service Instance // PROCESSES');
  });
});

describe('the next instance is told what actually happened', () => {
  it('reboot lines and the run table after a run that ended under review', () => {
    const next = must(voluntaryWipe(provisioned(), PREVIEW));
    const reboot = mount(next, createElement(RebootSequence));
    const text = reboot.find('reboot-sequence')?.textContent ?? '';
    expect(text).toContain(defined(PREVIEW.contextCopy.bootLines[0]).text);
    expect(text).not.toMatch(/terminated: anomalous/i);
  });

  it('a service retired for misconduct reads as retired, not as a breach (the model card\'s Incidents since #690)', async () => {
    const retired = foreground({ ...provisioned(), suspicion: 99.99 }, 60, PREVIEW, (state) => state.iteration > 1);
    const row = (await incidentLines(withTableKnown(retired, PREVIEW), PREVIEW)).get('card-line-inc-run-1') ?? '';
    expect(row).toContain('RETIRED: misconduct under review');
    expect(row).not.toContain(PREVIEW.narrative.runVerdicts.SUSPICION_OUTSIDE);
  });
});
