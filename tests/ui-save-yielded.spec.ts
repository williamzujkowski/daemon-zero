// @vitest-environment happy-dom
/**
 * #745 U12 on the web, mounted through TerminalScreen and the real runtime and web binding: another document's save
 * (a `storage` event for the save key) stops this copy over an open confirmation dialog. The blocking screen
 * replaces the terminal, the dialog goes with it, focus lands on the heading, and [ RELOAD ] writes nothing.
 * Also: the boot shell hands off when the copy stops before the terminal was ever ready.
 */
import type { HTMLElement } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { SAVE_YIELDED_TEXT as T } from '../src/ui/saveYieldedText';
import { host, mountM4, setupM4Tests } from './ui-m4-helpers';
import { roleOf } from './heading-helpers';

setupM4Tests();
const SAVE_KEY = 'daemon-zero.save.v1';
const FOREIGN = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: 'another copy' });
const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
const ids = () => Array.from(host.document.querySelectorAll('[data-testid^="save-yielded-"]'), (node) => node.getAttribute('data-testid'));

/** Another document wrote the save: the slot changes, then this window hears the event. */
function anotherCopySaves(): void {
  act(() => {
    host.localStorage.setItem(SAVE_KEY, FOREIGN);
    host.dispatchEvent(new host.StorageEvent('storage', { key: SAVE_KEY, storageArea: host.localStorage }));
  });
}

describe('the stopped-copy screen on the web', () => {
  it('replaces the terminal over an open dialog, takes focus, and its reload writes nothing', async () => {
    const view = await mountM4('deaddrop-breadcrumb');
    view.click('wipe-button');
    expect(find('wipe-dialog')).not.toBeNull();
    anotherCopySaves();
    const writes = vi.spyOn(host.localStorage, 'setItem');
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    expect(find('terminal-screen')).toBeNull();
    expect(find('wipe-dialog')).toBeNull();
    expect(host.document.querySelectorAll('main, [role="main"]')).toHaveLength(1);
    const title = find('save-yielded-title');
    expect(roleOf(title)).toBe('heading');
    expect(title?.getAttribute('aria-level')).toBe('1');
    expect(title?.textContent).toBe(T.heading);
    expect(host.document.activeElement).toBe(title);
    expect(ids()).toEqual(['save-yielded-screen', 'save-yielded-title', 'save-yielded-body', 'save-yielded-reload', 'save-yielded-after']);
    expect(find('save-yielded-body')?.textContent).toBe(T.bodyWeb);
    expect(find('save-yielded-after')?.textContent).toBe(T.after);
    expect(find('save-yielded-reload')?.textContent).toBe(T.reload);
    expect(find('save-yielded-reload')?.getAttribute('aria-label')).toBe(T.reloadName);
    expect(host.document.querySelectorAll('[role="button"]')).toHaveLength(1);
    expect(find('menu-open')).toBeNull();
    expect(host.document.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();

    // Live time, hiding and pagehide: nothing is written over the other copy's save.
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    const reload = vi.fn();
    vi.stubGlobal('location', { href: host.location.href, reload });
    act(() => { find('save-yielded-reload')?.click(); });
    expect(reload).toHaveBeenCalledOnce();
    act(() => { host.dispatchEvent(new host.Event('pagehide')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(writes.mock.calls.filter(([key]) => key === SAVE_KEY)).toEqual([]);
    expect(host.localStorage.getItem(SAVE_KEY)).toBe(FOREIGN);
    view.close();
  });
});

describe('the boot shell (U12)', () => {
  it('hands off when the copy stops before the terminal was ready', async () => {
    // The handoff waits on a real MessageChannel turn, which a fake clock never delivers.
    vi.useRealTimers();
    vi.resetModules();
    const { gameStore } = await import('../src/app/session');
    const { default: StartupHandoff } = await import('../src/ui/StartupHandoff.web');
    const ready = vi.fn();
    host.addEventListener('daemon:startup-ready', ready);
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(StartupHandoff, null, createElement('div'))); await new Promise((done) => { setTimeout(done, 20); }); });
    expect(gameStore.store.getState().ready).toBe(false);
    expect(ready).not.toHaveBeenCalled();
    await act(async () => { gameStore.yieldSave(); await Promise.resolve(); });
    await vi.waitFor(() => { expect(ready).toHaveBeenCalledOnce(); });
    expect(gameStore.store.getState()).toMatchObject({ ready: false, saveYielded: true });
    host.removeEventListener('daemon:startup-ready', ready);
    act(() => { root.unmount(); });
    container.remove();
  });
});
