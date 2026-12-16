// @vitest-environment happy-dom
/**
 * #736 on Android, rendered with the platform forced native (as tests/ui-native-warning-pin.spec.ts does): the
 * install text, no reload button, the lead line, and the escape as the only control. Focus moves by the
 * accessibility event, and Back (onRequestClose) in the confirmation acts as CANCEL. This is a render test, not a
 * device run: the emulator check is recorded separately.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SCHEMA_VERSION } from '../src/engine';
import { NEWER_SAVE_TEXT as T } from '../src/ui/newerSaveText';

const native = vi.hoisted(() => ({ focus: vi.fn(), values: new Map<string, string>(), writes: [] as string[] }));
vi.mock('react-native', async (original) => {
  const web = await original<Record<string, unknown> & { Platform: object; AccessibilityInfo: object }>();
  return { ...web, Platform: { ...web.Platform, OS: 'android' },
    AccessibilityInfo: { ...web.AccessibilityInfo, sendAccessibilityEvent: native.focus } };
});
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: {
    getItem: (key: string) => Promise.resolve(native.values.get(key) ?? null),
    setItem: (key: string, value: string) => { native.writes.push(key); native.values.set(key, value); return Promise.resolve(); },
  },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
async function click(id: string) {
  const node = find(id);
  if (!node) throw new Error('Missing ' + id);
  await act(async () => { node.click(); await vi.advanceTimersByTimeAsync(0); });
}

vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
afterAll(() => { vi.useRealTimers(); });

describe('the newer-save screen on Android', () => {
  it('tells the player to install the latest app, offers only the confirmed escape, and writes nothing', async () => {
    native.values.set('daemon-zero.save.v1', JSON.stringify({ version: 2, savedAtMs: 1, paused: false,
      game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) }));
    const { default: TerminalScreen } = await import('../src/ui/TerminalScreen');
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(TerminalScreen)); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    const screen = find('newer-save-screen');
    expect(screen).not.toBeNull();
    expect(find('terminal-screen')).toBeNull();
    expect(find('newer-save-body')?.textContent).toBe(T.bodyNative);
    expect(find('newer-save-reload')).toBeNull();
    expect(find('newer-save-status')).toBeNull();
    expect(find('newer-save-escape-lead')?.textContent).toBe(T.lead);
    const controls = Array.from(screen?.querySelectorAll('[role="button"]') ?? [], (node) => node.getAttribute('data-testid'));
    expect(controls).toEqual(['newer-save-reset']);
    expect(native.focus).toHaveBeenCalledWith(find('newer-save-title'), 'focus');

    await click('newer-save-reset');
    expect(native.focus).toHaveBeenLastCalledWith(find('newer-save-reset-title'), 'focus');
    // Back on Android reaches the Modal as onRequestClose, which the web build fires on Escape.
    await act(async () => {
      host.document.dispatchEvent(new host.KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(find('newer-save-reset-dialog')).toBeNull();
    expect(native.focus).toHaveBeenLastCalledWith(find('newer-save-reset'), 'focus');
    expect(native.writes).toEqual([]);

    await click('newer-save-reset');
    await click('newer-save-reset-confirm');
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(native.writes).toEqual(['daemon-zero.save.v1']);
    expect(find('newer-save-screen')).toBeNull();
    act(() => { root.unmount(); });
    container.remove();
  });
});
