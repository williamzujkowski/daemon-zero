// @vitest-environment happy-dom
/**
 * #745 U12 with the platform forced native (as tests/ui-newer-save-native.spec.ts does): the screen should never show
 * on Android, where one process holds the only runtime, but if the slot ever changes under it the copy stops with
 * the native body, no reload button and no line below it, and focus moves by the accessibility event. A render
 * test, not a device run.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SAVE_YIELDED_TEXT as T } from '../src/ui/saveYieldedText';
// Loaded once at collection, as the other TerminalScreen specs do, so its cold transform is not timed inside the case.
import '../src/ui/TerminalScreen';

const native = vi.hoisted(() => ({ focus: vi.fn(), values: new Map<string, string>(), writes: [] as string[] }));
vi.mock('react-native', async (original) => {
  const web = await original<Record<string, unknown> & { Platform: object; AccessibilityInfo: object }>();
  return { ...web, Platform: { ...web.Platform, OS: 'android' },
    AccessibilityInfo: { ...web.AccessibilityInfo, sendAccessibilityEvent: native.focus } };
});
// The native binding has no save-change prompt; the compare at the next write is what stops the copy.
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: {
    getItem: (key: string) => Promise.resolve(native.values.get(key) ?? null),
    setItem: (key: string, value: string) => { native.writes.push(key); native.values.set(key, value); return Promise.resolve(); },
  },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const SAVE_KEY = 'daemon-zero.save.v1';
const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');

vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
afterAll(() => { vi.useRealTimers(); });

describe('the stopped-copy screen on Android', () => {
  it('shows the native body with no button, and writes nothing more', async () => {
    vi.resetModules();
    const { default: TerminalScreen } = await import('../src/ui/TerminalScreen');
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(TerminalScreen)); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(find('terminal-screen')?.getAttribute('aria-busy')).toBe('false');
    const written = native.writes.length;
    expect(written).toBeGreaterThan(0);

    native.values.set(SAVE_KEY, 'another copy');
    await act(async () => { await vi.advanceTimersByTimeAsync(5_200); });

    const screen = find('save-yielded-screen');
    expect(screen).not.toBeNull();
    expect(find('terminal-screen')).toBeNull();
    expect(find('save-yielded-body')?.textContent).toBe(T.bodyNative);
    expect(find('save-yielded-reload')).toBeNull();
    expect(find('save-yielded-after')).toBeNull();
    expect(screen?.querySelectorAll('[role="button"]')).toHaveLength(0);
    expect(native.focus).toHaveBeenCalledWith(find('save-yielded-title'), 'focus');
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(native.writes).toHaveLength(written);
    expect(native.values.get(SAVE_KEY)).toBe('another copy');
    act(() => { root.unmount(); });
    container.remove();
  });
});
