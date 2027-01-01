// @vitest-environment happy-dom
/**
 * #736 web screen, mounted through TerminalScreen and the real runtime: the newer save blocks the terminal, the
 * order and names follow the spec, a result takes focus once (no live region), and the escape confirms first.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SCHEMA_VERSION } from '../src/engine';
import { NEWER_SAVE_TEXT as T } from '../src/ui/newerSaveText';
// Loaded once at collection, as every other TerminalScreen spec does, so its cold transform is not timed inside the
// first case (it took that case past the 5 s test timeout under load, #757). Each case still re-imports it after
// vi.resetModules() for a fresh runtime singleton, which only re-runs the cached modules.
import '../src/ui/TerminalScreen';
import { roleOf } from './heading-helpers';

const storage = vi.hoisted(() => ({ values: new Map<string, string>(), writes: [] as string[] }));
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.values.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.writes.push(key); storage.values.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const SAVE_KEY = 'daemon-zero.save.v1';
const NEWER = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) });
const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
const ids = () => Array.from(host.document.querySelectorAll('[data-testid^="newer-save-"]'), (node) => node.getAttribute('data-testid'));
async function flush() { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); }
async function click(id: string) {
  const node = find(id);
  if (!node) throw new Error('Missing ' + id);
  await act(async () => { node.click(); await vi.advanceTimersByTimeAsync(0); });
}

vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the newer-save screen on the web', () => {
  it('blocks the terminal, refuses a changed slot, checks the network, and the escape starts a run', async () => {
    vi.resetModules();
    storage.values.set(SAVE_KEY, NEWER);
    const { default: TerminalScreen } = await import('../src/ui/TerminalScreen');
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(TerminalScreen)); await vi.advanceTimersByTimeAsync(0); });
    await flush();

    // Structure: one main landmark, the level-1 heading focused, no terminal, nothing written.
    expect(find('terminal-screen')).toBeNull();
    expect(host.document.querySelectorAll('main, [role="main"]')).toHaveLength(1);
    const title = find('newer-save-title');
    expect(roleOf(title)).toBe('heading');
    expect(title?.getAttribute('aria-level')).toBe('1');
    expect(title?.textContent).toBe(T.heading);
    expect(host.document.activeElement).toBe(title);
    expect(find('newer-save-body')?.textContent).toBe(T.bodyWeb);
    expect(ids()).toEqual(['newer-save-screen', 'newer-save-title', 'newer-save-body', 'newer-save-reload', 'newer-save-escape-lead', 'newer-save-reset']);
    expect(find('newer-save-reload')?.getAttribute('aria-label')).toBe(T.reloadName);
    expect(find('newer-save-reset')?.getAttribute('aria-label')).toBe(T.escapeName);
    expect(find('newer-save-escape-lead')?.textContent).toBe(T.lead);
    expect(host.document.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(storage.writes).toEqual([]);

    // Reload: while checking the button stays focusable and named; the result takes focus after it.
    let answer: (value: unknown) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { answer = resolve; })));
    const reload = find('newer-save-reload');
    reload?.focus();
    await click('newer-save-reload');
    expect(reload?.getAttribute('aria-disabled')).toBe('true');
    expect(find('newer-save-status')?.textContent).toBe(T.checking);
    expect(host.document.activeElement).toBe(reload);
    await click('newer-save-reload');
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledOnce();
    expect(ids().indexOf('newer-save-status')).toBe(ids().indexOf('newer-save-reload') + 1);
    await act(async () => { answer({ ok: false, redirected: false, headers: { get: () => 'text/html' }, text: () => Promise.resolve('') });
      await vi.advanceTimersByTimeAsync(0); });
    expect(find('newer-save-status')?.textContent).toBe(T.unreachable);
    expect(host.document.activeElement).toBe(find('newer-save-status'));
    expect(reload?.getAttribute('aria-disabled')).not.toBe('true');

    // Escape: CANCEL comes first, the title is focused, and CANCEL returns focus to the escape.
    await click('newer-save-reset');
    const dialog = find('newer-save-reset-dialog');
    expect(dialog).not.toBeNull();
    expect(host.document.activeElement).toBe(find('newer-save-reset-title'));
    expect(find('newer-save-reset-title')?.textContent).toBe(T.confirmTitle);
    expect(dialog?.textContent).toContain(T.confirmDetail);
    expect(find('newer-save-reset-no-undo')?.textContent).toBe(T.noUndo);
    expect(find('newer-save-reset-cancel')?.getAttribute('aria-label')).toBe('Cancel Start a new run');
    expect(find('newer-save-reset-confirm')?.getAttribute('aria-label')).toBe('Confirm Start a new run');
    const buttons = Array.from(dialog?.querySelectorAll('[role="button"]') ?? [], (node) => node.getAttribute('data-testid'));
    expect(buttons).toEqual(['newer-save-reset-cancel', 'newer-save-reset-confirm']);
    await click('newer-save-reset-cancel');
    expect(find('newer-save-reset-dialog')).toBeNull();
    expect(host.document.activeElement).toBe(find('newer-save-reset'));

    // A slot another copy wrote to is refused, with no write, and the refusal takes focus.
    storage.values.set(SAVE_KEY, NEWER + ' ');
    await click('newer-save-reset');
    await click('newer-save-reset-confirm');
    expect(find('newer-save-status')?.textContent).toBe('The save changed while this was open. Reload the game.');
    expect(host.document.activeElement).toBe(find('newer-save-status'));
    expect(storage.writes).toEqual([]);

    // That copy's text is now held only by the slot; a fresh mount would hold it. Restore the original to confirm.
    storage.values.set(SAVE_KEY, NEWER);
    await click('newer-save-reset');
    await click('newer-save-reset-confirm');
    await flush();
    expect(storage.writes).toEqual([SAVE_KEY]);
    expect(JSON.parse(JSON.parse(storage.values.get(SAVE_KEY) ?? '{}').game as string)).toMatchObject({ schemaVersion: SCHEMA_VERSION });
    expect(find('newer-save-screen')).toBeNull();
    expect(find('terminal-screen')?.getAttribute('aria-busy')).toBe('false');
    act(() => { root.unmount(); });
    container.remove();
  });

  const ENVELOPE_3 = JSON.stringify({ version: 3, savedAtMs: 1, game: 'x' });
  const GAME = 'game:' + String(SCHEMA_VERSION + 1), ENVELOPE = 'envelope:' + String(SCHEMA_VERSION + 1);
  it.each([
    ['an envelope v3', 'envelope:3', true, ENVELOPE_3],
    ['an envelope v3', 'game:3', false, ENVELOPE_3],
    // #757: the game-schema direction, so a screen that always passes 'envelope' fails here and not only in e2e E4.
    ['a newer game schema', GAME, true, NEWER],
    ['a newer game schema', ENVELOPE, false, NEWER],
  ])('passes the held version kind to the attempt flag: %s save with %s shows "Still older" = %s (#747)', async (_kind, flag, stillOlder, saved) => {
    // A fresh session per mount: the runtime is a module singleton, and the case above replaced its save.
    vi.resetModules();
    storage.values.clear();
    storage.writes.length = 0;
    storage.values.set(SAVE_KEY, saved);
    host.sessionStorage.setItem('daemon-zero.update-attempt', flag);
    const { default: TerminalScreen } = await import('../src/ui/TerminalScreen');
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(TerminalScreen)); await vi.advanceTimersByTimeAsync(0); });
    await flush();
    expect(find('newer-save-screen')).not.toBeNull();
    expect(find('newer-save-status')?.textContent ?? null).toBe(stillOlder ? T.stillOlder : null);
    expect(host.document.activeElement).toBe(find('newer-save-title'));
    expect(storage.writes).toEqual([]);
    act(() => { root.unmount(); });
    container.remove();
    host.sessionStorage.removeItem('daemon-zero.update-attempt');
  });
});
