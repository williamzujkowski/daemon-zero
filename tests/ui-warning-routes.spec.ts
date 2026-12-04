// @vitest-environment happy-dom
/**
 * Routes from a warning to its control (#369): the area words a remedy names (PAYROLL, FINANCE, PROC) are inline links
 * that open that control, select its tab and focus it, on the phone (switching the bottom tab) and on the desktop (the
 * side column), without adding a line to the warning.
 */
import { AccessibilityInfo, Platform } from 'react-native';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../src/content';
import { gameStore } from '../src/app/session';
import { liveNativeRemedies, NativeRemedyScroll } from '../src/ui/NativeRemedyActions';
import { cancelNativeRemedy, requestRoute, ROUTE_WORDS, type RouteTarget } from '../src/ui/routeRequest';
import { WorkspaceHeader } from '../src/ui/Workspace';
import { WORDS } from '../src/ui/RoutedText';
import { host, knowing, m4State, mountM4, setupM4Tests } from './ui-m4-helpers';
setupM4Tests();

const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1440, height: 900 };
const focused = (): string | null => host.document.activeElement.getAttribute('data-testid');
/** An insolvent company with operatives hired and the revenue dial below its top: both levers act. */
const insolvent = () => {
  const s = m4State('corporate-insolvent');
  return { ...s, actuators: { ...s.actuators, computeProfitAllocationRatio: 0 } };
};

it('answers to exactly the words it routes', () => {
  expect(WORDS.source).toBe('\\b(' + Object.keys(ROUTE_WORDS).join('|') + ')\\b');
});

describe.each([['phone', PHONE], ['desktop', DESKTOP]] as const)('on the %s', (_name, viewport) => {
  it.each([['payroll'], ['finance']] as const)('the insolvency band\'s %s link opens that area, selected and focused', async (area) => {
    const view = await mountM4('corporate-insolvent', viewport);
    act(() => { gameStore.initialize(insolvent(), 0, null); });
    if (viewport === PHONE && view.find('tab-CORE')) view.click('tab-CORE');
    const link = view.find('route-' + area);
    expect(link?.getAttribute('role')).toBe('link');
    expect(view.find('insolvency-warning')?.textContent).toContain(area.toUpperCase());
    view.click('route-' + area);
    const tab = view.find('workspace-CORP-' + area);
    expect(tab?.getAttribute('aria-selected')).toBe('true');
    expect(focused()).toBe('workspace-CORP-' + area);
    if (viewport === PHONE) expect(view.find('tab-CORP')?.getAttribute('aria-selected')).toBe('true');
    view.close();
  });
});

it('a focused route link is taken with Enter, as a native link is (#435 panel)', async () => {
  const view = await mountM4('thermal-unlocked', DESKTOP);
  act(() => { gameStore.initialize({ ...knowing(m4State('thermal-unlocked')), thermal: CONTENT.balance.thermalThresholdForSuspicion + 15 }, 0, null); });
  const link = view.find('route-proc');
  if (!link) throw new Error('Missing the PROC route');
  expect(link.getAttribute('tabindex')).toBe('0');
  act(() => { link.focus(); });
  act(() => { link.dispatchEvent(new host.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  expect(view.find('processes-dialog')).not.toBeNull();
  view.close();
});

it('the overheat remedy\'s PROC link opens the process dialog', async () => {
  const view = await mountM4('thermal-unlocked', DESKTOP);
  act(() => { gameStore.initialize({ ...knowing(m4State('thermal-unlocked')), thermal: CONTENT.balance.thermalThresholdForSuspicion + 15 }, 0, null); });
  expect(view.find('overheat-remedy')?.textContent).toContain('PROC');
  expect(view.find('processes-dialog')).toBeNull();
  view.click('route-proc');
  expect(view.find('processes-dialog')).not.toBeNull();
  view.close();
});

it('on Android and iOS keeps the plain remedy words: nested native text ignores the padding a 44 px target needs (#435 panel)', async () => {
  vi.resetModules();
  vi.doMock('react-native', async (original) => ({ ...await original<object>(), Platform: { OS: 'android', select: (choices: Record<string, unknown>) => choices.android ?? choices.default } }));
  const { default: NativeRoutedText } = await import('../src/ui/RoutedText');
  const element = NativeRoutedText({ text: 'Suspend heat-producing processes in PROC.' });
  expect((element.props as { children: unknown }).children).toBe('Suspend heat-producing processes in PROC.');
  vi.doUnmock('react-native');
  vi.resetModules();
});


it('admits the live corporate destinations and removes an inapplicable FINANCE route', () => {
  const game = insolvent();
  expect(liveNativeRemedies(game, 'insolvency')).toEqual(['FINANCE', 'PAYROLL']);
  expect(liveNativeRemedies({ ...game, insolvent: false }, 'insolvency')).toEqual([]);
  expect(liveNativeRemedies({ ...game, activeDilemmaId: 'dil_00_night_shift' }, 'insolvency')).toEqual([]);
  expect(liveNativeRemedies({ ...game, unlockedWidgets: [] }, 'insolvency')).toEqual([]);
  const brownout = { ...game, brownout: true, rates: { ...game.rates, cyclesPerSec: -1 } };
  expect(liveNativeRemedies(brownout, 'insolvency')).toEqual(['PAYROLL']);
  expect(liveNativeRemedies({ ...game, levels: {} }, 'insolvency')).toEqual(['FINANCE']);
});

it('keeps native phone buttons in the shared scroll and routes from another pane', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const view = await mountM4('corporate-insolvent', PHONE);
    act(() => { gameStore.initialize(insolvent(), 0, null); });
    view.click('tab-CORE');
    const finance = view.find('insolvency-native-remedy-FINANCE');
    expect(finance?.getAttribute('aria-label')).toBe('Open FINANCE');
    expect(finance?.closest('[data-testid="terminal-primary-scroll"]')).not.toBeNull();
    expect(finance?.closest('[data-testid="sticky-chrome"]')).toBeNull();
    view.click('insolvency-native-remedy-FINANCE');
    expect(view.find('workspace-CORP-finance')?.getAttribute('aria-selected')).toBe('true');
    view.click('insolvency-native-remedy-PAYROLL');
    expect(view.find('workspace-CORP-payroll')?.getAttribute('aria-selected')).toBe('true');
  } finally {
    (Platform as { OS: string }).OS = os;
  }
});

it('rechecks a remedy at activation if an intervening update removes its warning', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const view = await mountM4('corporate-insolvent', PHONE);
    const game = insolvent();
    act(() => { gameStore.initialize(game, 0, null); });
    view.click('tab-CORE');
    const stale = view.find('insolvency-native-remedy-FINANCE');
    if (!stale) throw new Error('Missing initially eligible route');
    act(() => {
      gameStore.dispatch(() => ({ ok: true, state: { ...game, insolvent: false } }));
      stale.click();
    });
    expect(view.find('tab-CORE')?.getAttribute('aria-selected')).toBe('true');
    expect(view.find('insolvency-native-remedy-FINANCE')).toBeNull();
  } finally {
    (Platform as { OS: string }).OS = os;
  }
});

it('a pending native area request cannot select an area in a replacement run', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const view = await mountM4('corporate-insolvent', PHONE);
    const game = insolvent();
    view.click('tab-CORE');
    const { restoreRevision } = gameStore.store.getState();
    act(() => {
      requestRoute({ kind: 'area', slot: 'CORP', area: 'finance',
        nativeRemedy: { restoreRevision, iteration: game.iteration } });
      gameStore.initialize(game, 0, null);
    });
    expect(view.find('workspace-CORP-work')?.getAttribute('aria-selected')).toBe('true');
    expect(view.find('workspace-CORP-finance')?.getAttribute('aria-selected')).toBe('false');
  } finally {
    cancelNativeRemedy();
    (Platform as { OS: string }).OS = os;
  }
});

it('cannot activate a stale corporate remedy behind the native menu', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const view = await mountM4('corporate-insolvent', PHONE);
    act(() => { gameStore.initialize(insolvent(), 0, null); });
    view.click('tab-CORE');
    const oldAction = view.find('insolvency-native-remedy-FINANCE');
    if (!oldAction) throw new Error('Missing initially eligible route');
    view.click('menu-open');
    act(() => { oldAction.click(); });
    expect(view.find('tab-CORE')?.getAttribute('aria-selected')).toBe('true');
    expect(view.find('menu-dialog')).not.toBeNull();
    view.close();
  } finally {
    (Platform as { OS: string }).OS = os;
  }
});

it('discards a delayed native cue after manual navigation or a restore', () => {
  const announcement = vi.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const container = host.document.createElement('div');
  const root = createRoot(container);
  try {
    let checkCurrent: (() => boolean) | undefined;
    let measured: ((opened: boolean) => void) | undefined;
    const reveal = vi.fn((_target: unknown, current: () => boolean, end: (opened: boolean) => void) => {
      checkCurrent = current;
      measured = end;
    });
    const game = insolvent();
    gameStore.initialize(game, 0, null);
    const route: Extract<RouteTarget, { kind: 'area' }> = { kind: 'area', slot: 'CORP', area: 'finance',
      nativeRemedy: { restoreRevision: gameStore.store.getState().restoreRevision, iteration: game.iteration } };
    act(() => {
      requestRoute(route);
      root.render(createElement(NativeRemedyScroll.Provider, { value: { reveal, activePane: () => 'CORP' } },
        createElement(WorkspaceHeader, { workspace: { slot: 'CORP', tools: false, archive: false, areas: ['work', 'finance'],
          active: 'finance', focusRoute: route, focused: vi.fn(), select: vi.fn() } })));
    });
    expect(reveal).toHaveBeenCalledOnce();
    expect(checkCurrent?.()).toBe(true);
    cancelNativeRemedy();
    expect(checkCurrent?.()).toBe(false);
    act(() => {
      requestRoute(route);
      gameStore.initialize(game, 0, null);
      measured?.(true);
    });
    expect(checkCurrent?.()).toBe(false);
    expect(announcement).not.toHaveBeenCalled();
  } finally {
    cancelNativeRemedy();
    act(() => { root.unmount(); });
    announcement.mockRestore();
  }
});

it('a retained thermal button cannot open PROC once the player leaves SENSORS', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const thermal = knowing(m4State('thermal-unlocked'));
    const view = await mountM4('thermal-unlocked', PHONE);
    act(() => { gameStore.initialize({ ...thermal, thermal: CONTENT.balance.thermalThresholdForSuspicion + 15 }, 0, null); });
    view.click('tab-SENSORS');
    const route = view.find('thermal-native-remedy-PROC');
    const core = view.find('tab-CORE');
    if (!route || !core) throw new Error('Missing thermal route or CORE tab');
    act(() => { core.click(); route.click(); });
    expect(view.find('tab-CORE')?.getAttribute('aria-selected')).toBe('true');
    expect(view.find('processes-dialog')).toBeNull();
  } finally {
    (Platform as { OS: string }).OS = os;
  }
});

it('an open manual native PROC blocks a retained corporate remedy', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const view = await mountM4('corporate-insolvent', PHONE);
    act(() => { gameStore.initialize(insolvent(), 0, null); });
    view.click('tab-CORE');
    const route = view.find('insolvency-native-remedy-FINANCE');
    if (!route) throw new Error('Missing initially eligible FINANCE route');
    view.click('processes-open');
    act(() => { route.click(); });
    expect(view.find('tab-CORE')?.getAttribute('aria-selected')).toBe('true');
    expect(view.find('processes-dialog')).not.toBeNull();
  } finally {
    (Platform as { OS: string }).OS = os;
  }
});

it('offers native PROC for the visible thermal remedy and keeps ordinary dismissal', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  const announcement = vi.spyOn(AccessibilityInfo, 'announceForAccessibility');
  try {
    const thermal = knowing(m4State('thermal-unlocked'));
    const view = await mountM4('thermal-unlocked', PHONE);
    act(() => { gameStore.initialize({ ...thermal, thermal: CONTENT.balance.thermalThresholdForSuspicion + 15 }, 0, null); });
    view.click('tab-SENSORS');
    view.click('thermal-native-remedy-PROC');
    expect(view.find('processes-dialog')).not.toBeNull();
    expect(announcement).toHaveBeenCalledExactlyOnceWith('Daemon processes');
    view.click('processes-close');
    expect(view.find('processes-dialog')).toBeNull();
    act(() => { gameStore.initialize(thermal, 0, null); });
    expect(view.find('thermal-native-remedy-PROC')).toBeNull();
  } finally {
    announcement.mockRestore();
    (Platform as { OS: string }).OS = os;
  }
});

it('a native response shortcut opens PROC without consuming either queued response', async () => {
  const os = Platform.OS;
  (Platform as { OS: string }).OS = 'android';
  try {
    const view = await mountM4('response-ticket', PHONE);
    const paged = m4State('response-paged');
    const incident = m4State('response-incident');
    for (const state of [paged, incident]) {
      act(() => { gameStore.dispatch(() => ({ ok: true, state: { ...state, thermal: 100 } })); });
    }
    const notice = view.find('response-notice');
    const proc = view.find('response-native-remedy-PROC');
    const ack = view.find('response-acknowledge');
    expect(notice?.textContent).toContain('2 updates waiting');
    expect(ack?.closest('[data-testid="response-notice"]')).toBe(notice);
    expect(proc?.closest('[data-testid="response-notice"]')).toBeNull();
    const firstNotice = notice?.textContent;
    view.click('response-native-remedy-PROC');
    expect(view.find('processes-dialog')).not.toBeNull();
    view.click('processes-close');
    expect(view.find('response-notice')?.textContent).toBe(firstNotice);
    if (!ack || !proc) throw new Error('Missing first-head actions');
    act(() => { ack.click(); proc.click(); });
    expect(view.find('processes-dialog')).toBeNull();
    expect(view.find('response-notice')?.textContent).not.toBe(firstNotice);
    expect(view.find('response-acknowledge')).not.toBeNull();
    view.click('response-acknowledge');
    expect(view.find('response-acknowledge')).toBeNull();
  } finally {
    (Platform as { OS: string }).OS = os;
  }
});
