// @vitest-environment happy-dom
/**
 * #699: every surface that reads AEGIS's lock goes through `aegisLockTenths` and `aegisLockShown`. These pins were
 * recorded on main before the surfaces were routed through the helpers, so they prove each surface shows what it did:
 * the console's meter and warning, the utility-page status, the live announcement and the departure preview.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import type { GameState } from '../src/engine';
import { CONTENT } from '../src/content';
import { gameRuntime, gameStore } from '../src/app/session';
import AegisStatus from '../src/ui/widgets/AegisStatus';
import Announcer from '../src/ui/Announcer';
import UtilityStatus from '../src/ui/UtilityStatus';
import { settle } from './app-helpers';
import { grant, must, onHost, PHASE1, PHASE2 } from './helpers';
import { depart, recallAnnouncedWithUplink } from './departure-helpers';
import { leased, released } from './lawful-helpers';
import { jobSurface } from './jobSurface';
import AssignmentPanel from '../src/ui/AssignmentPanel';
import { threatWidget } from '../src/ui/registry/widgetRegistry';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); });

async function mount(state: GameState, element: ReactElement) {
  if (!stop) {
    vi.useFakeTimers();
    stop = gameRuntime.start();
    await settle();
  }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(element); await settle(); });
  const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = (id: string) => { act(() => { find(id)?.click(); }); };
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { find, click, container, close };
}

// Every state below is reached through public actions; the lock is a FIXTURE patch, labelled where it is set.
const phase2 = grant(onHost(), ...PHASE1, ...PHASE2.filter((id) => id !== 'p2_firewall_breach'));
const breached = grant(phase2, 'p2_firewall_breach');
const earlyPhase3 = grant(breached, 'p3_botnet_mesh');
const beacon = grant(earlyPhase3, 'p3_steganography_beacon');
const rack = leased();
const departed = must(depart(rack));
const releasedCompany = released();

/** Each lock with the console meter's value, its readout, and whether the HUD's CRITICAL rule holds, as main showed them. */
const LOCKS: readonly (readonly [number, string, string, boolean])[] = [
  [0, '0', '0.0 / 100%', false], [40.04, '40', '40.0 / 100%', false], [40.06, '40.1', '40.1 / 100%', false],
  [64.96, '65', '65.0 / 100%', false], [89.94, '89.9', '89.9 / 100%', false], [89.9499999, '89.9', '89.9 / 100%', false],
  [89.95, '90', '90.0 / 100%', true], [90, '90', '90.0 / 100%', true], [99.96, '100', '100.0 / 100%', true],
];
const WARNING = 'WARNING: hunter lock near completion.';
const STATUS = 'AEGIS LOCK CRITICAL: return to the game.';
const SPOKEN = 'AEGIS hunter lock past 90%: the hunters are close to locking on.';
const POSTURE = 'Standing budget: no response rung calls for more.';

/** What the console's meter, the utility status and the announcer say at each lock, the lock crossing up from 0. */
async function observe(state: GameState) {
  const view = await mount(state, createElement('div', null, createElement('div', { 'data-testid': 'console-panel' }, createElement(AegisStatus)), createElement(UtilityStatus), createElement(Announcer)));
  return LOCKS.map(([lock]) => {
    act(() => { gameStore.initialize({ ...state, aegisLock: 0 }, 0, null); });
    // FIXTURE: only the lock is patched, as a tick would move it, so the announcer hears a crossing.
    act(() => { gameStore.dispatch((game) => ({ ok: true, state: { ...game, aegisLock: lock } })); });
    const meter = view.find('aegis-lock');
    return { now: meter?.getAttribute('aria-valuenow'), text: meter?.getAttribute('aria-valuetext'),
      panel: view.find('console-panel')?.textContent ?? '',
      status: view.find('menu-status')?.textContent ?? '', spoken: view.find('announcer')?.textContent ?? '' };
  });
}

describe('the AEGIS lock surfaces show what they showed before #699', () => {
  // [state, phase, console open, posture stated]
  const cases = [['phase 2', phase2, 2, false, true], ['the breach (Phase 3, console closed)', breached, 3, false, true],
    ['early Phase 3 (console closed)', earlyPhase3, 3, false, true], ['Phase 3 with the beacon (console open)', beacon, 3, true, true],
    ['departed (Phase 2, console opened by the route)', departed, 2, true, false], ['released company (Phase 4)', releasedCompany, 4, true, true]] as const;
  for (const [name, state, phase, open, postured] of cases) {
    it(name + ': the meter, the utility status and the announcement at every lock', async () => {
      expect(state.currentPhase).toBe(phase);
      expect(state.unlockedWidgets.includes(threatWidget)).toBe(open);
      const rows = await observe(state);
      rows.forEach((row, index) => {
        const [lock, now, text, critical] = LOCKS[index] ?? [];
        const label = name + ' at ' + String(lock);
        expect(row.now, label).toBe(now);
        expect(row.text, label).toBe(text);
        expect(row.panel, label).toContain('AEGIS lock: ' + String(text));
        expect(row.panel.includes(WARNING), label).toBe(critical);
        expect(row.panel.includes(POSTURE), label).toBe(phase >= 3 && postured);
        // The utility page and the live region speak of the lock only once the console that shows it is open.
        expect(row.status, label).toBe(open && critical ? STATUS : '');
        expect(row.spoken, label).toBe(open && critical ? SPOKEN : '');
      });
    });
  }

  it('the meter reads the HUD\'s tenths in full at the warning line', async () => {
    const rows = await observe(beacon);
    expect(rows[6]?.panel).toBe('AEGIS lock: 90.0 / 100%[###########.]Scan rate: 0.000 /s' + POSTURE + WARNING);
  });

  it('the departure preview: the hunter sweep in numbers only once the console is open', async () => {
    const surface = () => createElement('div', null, jobSurface(), createElement(AssignmentPanel, { placement: 'offer' }));
    // FIXTURE: the console added to the leased rack, as ui-departure.spec.ts does; no lawful state holds both.
    const seen = { ...rack, unlockedWidgets: [...rack.unlockedWidgets, threatWidget] };
    const threats: string[] = [];
    for (const state of [rack, seen, recallAnnouncedWithUplink()]) {
      const view = await mount(state, surface());
      view.click('departure-review');
      threats.push(view.find('departure-threat')?.textContent ?? '');
      view.close();
    }
    const words = 'Beyond the facility network, an instance that left without agreement is swept for; an authorized or released company is not. Heat over the operating limit becomes evidence.';
    expect(threats).toEqual([words, 'Hunter sweep: +0.00/s now, +0.00/s after. Heat over the operating limit becomes evidence.', words]);
  });
});

describe('one source for whether the lock is shown (#699)', () => {
  it('the lock\'s host in content is the minds console the registry names', () => {
    expect(CONTENT.world.hostWidget).toBe(threatWidget);
  });

  /** Every project module `file` reaches through static imports and re-exports. */
  function reachable(file: string): Set<string> {
    const seen = new Set<string>(), stack = [file];
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      // Reads only this checkout's own source files, reached from a fixed start.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      for (const [, spec] of readFileSync(next, 'utf8').matchAll(/^\s*(?:import|export)[^'"]*?from\s+'(\.[^']+)'/gm)) {
        const base = resolve(dirname(next), spec ?? '');
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        const found = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find((candidate) => existsSync(candidate));
        if (found !== undefined) stack.push(found);
      }
    }
    return seen;
  }

  it('the dead-drop panel, which the registry imports, never imports the registry back, directly or through another module', () => {
    const src = join(__dirname, '..', 'src', 'ui');
    const graph = reachable(join(src, 'widgets', 'DeadDrop.tsx'));
    // The walk is real: it reaches the module the confirmation reads the lock's visibility from.
    expect(graph.has(join(src, 'aegisLock.ts'))).toBe(true);
    expect(graph.has(join(src, 'registry', 'widgetRegistry.tsx'))).toBe(false);
  });
});
