// @vitest-environment happy-dom
import { AccessibilityInfo, type Platform, type ScrollView, type View } from 'react-native';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { gameStore } from '../src/app/session';
import { host, knowing, m4State, mountM4, setupM4Tests } from './ui-m4-helpers';

const geometry = vi.hoisted(() => ({
  dimensions: { width: 320, height: 568, scale: 2, fontScale: 2 },
  heights: { viewport: 467, band: 470, cue: 57 },
  measured: [] as string[],
  scrollTo: vi.fn(),
  focus: vi.fn(),
  listeners: new Set<() => void>(),
  delayed: [] as Array<() => void>,
  deferMeasurement: false,
}));

vi.mock('react-native', async (original) => {
  const native = await original<{ Platform: typeof Platform; AccessibilityInfo: typeof AccessibilityInfo;
    ScrollView: typeof ScrollView; View: typeof View }>();
  const { createElement, useImperativeHandle, useLayoutEffect, useSyncExternalStore } = await import('react');
  type MockProps = {
    testID?: string;
    ref?: React.Ref<unknown>;
    onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
  };
  type Area = keyof typeof geometry.heights;
  const measure = (area: Area) => (receive: (x: number, y: number, width: number, height: number) => void) => {
    geometry.measured.push(area);
    receive(0, 0, geometry.dimensions.width, geometry.heights[area]);
  };
  const completion = (area: Area, onLayout: MockProps['onLayout']) => {
    onLayout?.({ nativeEvent: { layout: { width: geometry.dimensions.width, height: geometry.heights[area] } } });
  };
  return {
    ...native,
    Platform: { ...native.Platform, OS: 'android' },
    AccessibilityInfo: { ...native.AccessibilityInfo, sendAccessibilityEvent: geometry.focus, isScreenReaderEnabled: () => Promise.resolve(true) },
    useWindowDimensions: () => useSyncExternalStore((listener) => {
      geometry.listeners.add(listener);
      return () => { geometry.listeners.delete(listener); };
    }, () => geometry.dimensions),
    ScrollView({ ref, onLayout, ...rest }: MockProps) {
      useImperativeHandle(ref, () => ({
        getNativeScrollRef: () => ({ measure: measure('viewport'), measureInWindow: measure('viewport') }),
        getInnerViewRef: () => ({}),
        scrollTo: geometry.scrollTo,
      }), []);
      // Emit only true layout changes; an identical-height font/width epoch must request a read explicitly.
      useLayoutEffect(() => { completion('viewport', onLayout); }, [geometry.heights.viewport]);
      return createElement(native.ScrollView, rest);
    },
    View({ ref, onLayout, ...rest }: MockProps) {
      const area = rest.testID === 'warning-band-layout' ? 'band' : rest.testID === 'warning-cue-layout' ? 'cue' : null;
      useImperativeHandle(ref, () => ({
        testID: rest.testID,
        ...(area === null ? {} : { measure: measure(area) }),
        measureInWindow: (receive: (x: number, y: number, width: number, height: number) => void) => {
          receive(0, 61, geometry.dimensions.width, geometry.heights.band);
        },
        measureLayout: (_parent: unknown, receive: (x: number, y: number) => void) => {
          if (geometry.deferMeasurement) geometry.delayed.push(() => { receive(0, 200); });
          else receive(0, 200);
        },
      }), [area, rest.testID]);
      const height = area === null ? -1 : geometry.heights[area];
      useLayoutEffect(() => { if (area !== null) completion(area, onLayout); }, [area, height]);
      return createElement(native.View, rest);
    },
  };
});

setupM4Tests();

it('keeps one live warning region, the exact ACK and pane through mounted overflow epochs', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  const announce = vi.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const focus = geometry.focus;
  try {
    const view = await mountM4('corporate-insolvent', { width: 320, height: 568 });
    const original = knowing(m4State('corporate-insolvent'));
    act(() => { gameStore.initialize(original, 0, null); });
    act(() => { gameStore.dispatch(() => ({ ok: true, state: { ...original, alertLevel: original.alertLevel + 1 } })); });
    act(() => { vi.advanceTimersToNextFrame(); });
    const ack = view.find('response-acknowledge');
    const notice = view.find('response-notice');
    view.click('tab-CORP');
    view.click('workspace-CORP-payroll');
    const tab = view.find('tab-CORP');
    expect(ack).not.toBeNull();
    expect(view.find('warning-compact-cue')?.getAttribute('aria-disabled')).not.toBe('true');
    expect(view.find('warning-compact-cue')).not.toBeNull();
    // The mocked native dimensions store re-renders the mounted tree without a restore.
    const renderEpoch = (width: number, band: number) => {
      geometry.dimensions = { ...geometry.dimensions, width };
      geometry.heights.band = band;
      act(() => { for (const listener of geometry.listeners) listener(); });
      act(() => { vi.advanceTimersToNextFrame(); });
    };
    renderEpoch(360, 154);
    expect(view.find('warning-compact-cue')).toBeNull();
    renderEpoch(320, 470);
    expect(view.find('warning-compact-cue')).not.toBeNull();
    geometry.measured.length = 0;
    renderEpoch(321, 470);
    expect(geometry.measured).toContain('viewport');
    expect(geometry.measured).toContain('band');
    expect(view.find('warning-compact-cue')).not.toBeNull();
    expect(host.document.querySelectorAll('[data-testid="alert-band"]')).toHaveLength(1);
    expect(view.find('response-acknowledge')).toBe(ack);
    expect(view.find('response-notice')).toBe(notice);
    expect(view.find('tab-CORP')).toBe(tab);
    expect(tab?.getAttribute('aria-selected')).toBe('true');
    expect(view.find('workspace-CORP-payroll')?.getAttribute('aria-selected')).toBe('true');
    expect(announce).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    expect(gameStore.store.getState().game.alertLevel).toBe(original.alertLevel + 1);
    geometry.scrollTo.mockClear();
    view.click('warning-compact-cue');
    await act(async () => { vi.advanceTimersToNextFrame(); await Promise.resolve(); });
    expect(geometry.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 139, animated: false });
    expect(focus).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ testID: 'alert-band' }), 'focus');
    expect(announce).not.toHaveBeenCalled();
    expect(view.find('response-acknowledge')).toBe(ack);

    geometry.deferMeasurement = true;
    geometry.scrollTo.mockClear();
    focus.mockClear();
    view.click('warning-compact-cue');
    expect(geometry.delayed).toHaveLength(1);
    view.click('workspace-CORP-work');
    act(() => { geometry.delayed.shift()?.(); });
    expect(geometry.scrollTo).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    expect(view.find('response-acknowledge')).toBe(ack);
  } finally {
    vi.restoreAllMocks();
  }
});
