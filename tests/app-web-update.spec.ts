/**
 * #736 "Reload to update" (spec revision 4 section 4 as amended by revision 5 D1-D3): probe the network shell,
 * compare its hashed files with the running document's, and only then clear this scope's offline copy and reload.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  attemptedUpdate, clearUpdateAttempt, reloadToUpdate, scopeOf, UPDATE_ATTEMPT_KEY, withoutFresh, type UpdateEnvironment,
} from '../src/app/webUpdate';

const ORIGIN = 'https://example.test';
const SCOPE = ORIGIN + '/daemon-zero/';
const OLD_JS = '_expo/static/js/web/index-0123456789abcdef.js';
const NEW_JS = '_expo/static/js/web/index-fedcba9876543210.js';
const CSS = '_expo/static/css/web-00112233445566778899.css';
const prefix = (scope: string) => 'daemon-zero-offline:' + encodeURIComponent(scope) + ':';

function shell(files: string[], marker = true): string {
  return '<!doctype html><html><head>' + (marker ? '<script data-daemon-offline>/* register */</script>' : '') +
    files.map((file) => file.endsWith('.css') ? `<link rel="stylesheet" href="${file}">` : `<script src="${file}" defer></script>`).join('') +
    '</head><body><main id="boot"></main></body></html>';
}

function response(body: string, init: { ok?: boolean; redirected?: boolean; type?: string } = {}) {
  return { ok: init.ok ?? true, redirected: init.redirected ?? false,
    headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? init.type ?? 'text/html; charset=utf-8' : null },
    text: () => Promise.resolve(body) };
}

function environment(options: { baseURI?: string; running?: string[]; fetched?: ReturnType<typeof response> | Error;
  cacheKeys?: string[]; scopes?: string[] } = {}) {
  const baseURI = options.baseURI ?? SCOPE;
  const scope = scopeOf(baseURI);
  const registrations = (options.scopes ?? ['https://example.test/', ORIGIN + '/other/', scope]).map((at) => ({
    scope: at, unregister: vi.fn(() => Promise.resolve(true)),
  }));
  const session = new Map<string, string>();
  const fetched = options.fetched ?? response(shell(['/daemon-zero/' + NEW_JS, '/daemon-zero/' + CSS]));
  const env = {
    baseURI,
    documentAssets: () => (options.running ?? [OLD_JS, CSS]).map((file) => new URL(file, scope).href),
    fetch: vi.fn(() => fetched instanceof Error ? Promise.reject(fetched) : Promise.resolve(fetched)),
    caches: {
      keys: vi.fn(() => Promise.resolve(options.cacheKeys ?? [prefix(scope) + 'old', prefix(scope) + 'new', 'another-web-app',
        prefix(ORIGIN + '/other/') + 'v1', prefix(ORIGIN + '/') + 'v1'])),
      delete: vi.fn((_name: string) => Promise.resolve(true)),
      match: vi.fn(() => Promise.resolve(undefined)),
    },
    serviceWorker: { getRegistrations: vi.fn(() => Promise.resolve(registrations)) },
    session: { getItem: (key: string) => session.get(key) ?? null, setItem: vi.fn((key: string, value: string) => { session.set(key, value); }),
      removeItem: (key: string) => { session.delete(key); } },
    replace: vi.fn(),
  };
  const typed: UpdateEnvironment = env;
  expect(typed.baseURI).toBe(baseURI);
  return { env, registrations, session, scope };
}

function nothingCleared(t: ReturnType<typeof environment>) {
  expect(t.env.caches.keys).not.toHaveBeenCalled();
  expect(t.env.caches.delete).not.toHaveBeenCalled();
  expect(t.env.serviceWorker.getRegistrations).not.toHaveBeenCalled();
  for (const registration of t.registrations) expect(registration.unregister).not.toHaveBeenCalled();
  expect(t.env.session.setItem).not.toHaveBeenCalled();
  expect(t.env.replace).not.toHaveBeenCalled();
}

describe('reloadToUpdate', () => {
  it('probes the shell URL with a fresh HTTP cache entry and no redirects', async () => {
    const t = environment();
    await reloadToUpdate(t.env, 46);
    expect(t.env.fetch).toHaveBeenCalledWith(SCOPE + '?fresh=1', { cache: 'reload', redirect: 'error' });
  });

  it.each([
    ['the network fails (offline, or a redirect refused)', new TypeError('Failed to fetch')],
    ['a 404 page', response(shell([NEW_JS]), { ok: false })],
    ['a redirected response', response(shell([NEW_JS]), { redirected: true })],
    ['a text/plain body', response(shell([NEW_JS]), { type: 'text/plain' })],
    ['a captive portal or another site\'s 200', response('<html><body>Sign in to Wi-Fi</body></html>')],
    ['a page without the offline bootstrap', response(shell([NEW_JS], false))],
    ['a shell whose files are not content-hashed', response(shell(['_expo/static/js/web/index.js']))],
    ['a shell whose hashed file is on another origin', response(shell(['https://cdn.example/_expo/static/js/web/index-fedcba9876543210.js']))],
  ])('is unreachable when %s, and clears nothing', async (_name, fetched) => {
    const t = environment({ fetched });
    expect(await reloadToUpdate(t.env, 46)).toBe('unreachable');
    nothingCleared(t);
  });

  it('is unreachable when the body cannot be read', async () => {
    const t = environment({ fetched: { ...response(''), text: () => Promise.reject(new Error('aborted')) } });
    expect(await reloadToUpdate(t.env, 46)).toBe('unreachable');
    nothingCleared(t);
  });

  it('reports the newest version when the shell names only files the document has, written relative or absolute', async () => {
    for (const files of [[OLD_JS, CSS], ['./' + OLD_JS], ['/daemon-zero/' + OLD_JS, SCOPE + CSS]]) {
      const t = environment({ fetched: response(shell(files)) });
      expect(await reloadToUpdate(t.env, 46)).toBe('newest');
      nothingCleared(t);
      expect(t.env.caches.match).not.toHaveBeenCalled();
    }
  });

  it('ignores lazily loaded chunks the running page has beyond the shell', async () => {
    const t = environment({ running: [OLD_JS, CSS, '_expo/static/js/web/lazy-aaaaaaaaaaaaaaaa.js'], fetched: response(shell([OLD_JS])) });
    expect(await reloadToUpdate(t.env, 46)).toBe('newest');
  });

  it('on a different build clears only this scope, records the attempt and reloads the shell URL', async () => {
    const t = environment();
    expect(await reloadToUpdate(t.env, 46)).toBe('reloading');
    const [parent, sibling, exact] = t.registrations;
    expect(parent?.unregister).not.toHaveBeenCalled();
    expect(sibling?.unregister).not.toHaveBeenCalled();
    expect(exact?.unregister).toHaveBeenCalledOnce();
    expect(t.env.caches.delete.mock.calls.map(([key]) => key).sort()).toEqual([prefix(SCOPE) + 'new', prefix(SCOPE) + 'old']);
    expect(t.env.caches.match).not.toHaveBeenCalled();
    expect(t.session.get(UPDATE_ATTEMPT_KEY)).toBe('46');
    expect(t.env.replace).toHaveBeenCalledWith(SCOPE + '?fresh=1');
  });

  it('decides "different" from the document alone, with two release caches present', async () => {
    // The newer cache would match the network shell; reading it could call the build the same. Nothing reads it.
    const t = environment({ cacheKeys: [prefix(SCOPE) + 'older', prefix(SCOPE) + 'newer-equals-network'] });
    expect(await reloadToUpdate(t.env, 46)).toBe('reloading');
    expect(t.env.caches.match).not.toHaveBeenCalled();
  });

  it('still reloads when unregistering, listing or deleting caches, or recording the attempt fails', async () => {
    const t = environment();
    for (const registration of t.registrations) registration.unregister.mockImplementation(() => Promise.reject(new Error('no')));
    t.env.caches.delete.mockImplementation(() => Promise.reject(new Error('no')));
    t.env.session.setItem.mockImplementation(() => { throw new Error('quota'); });
    expect(await reloadToUpdate(t.env, 46)).toBe('reloading');
    expect(t.env.replace).toHaveBeenCalledOnce();
    const u = environment();
    u.env.caches.keys.mockImplementation(() => Promise.reject(new Error('no')));
    u.env.serviceWorker.getRegistrations.mockImplementation(() => Promise.reject(new Error('no')));
    expect(await reloadToUpdate(u.env, 46)).toBe('reloading');
    expect(u.env.replace).toHaveBeenCalledOnce();
    const bare = environment();
    expect(await reloadToUpdate({ ...bare.env, caches: undefined, serviceWorker: undefined, session: undefined }, 46)).toBe('reloading');
    expect(bare.env.replace).toHaveBeenCalledOnce();
  });

  it('resolves the scope and the reload target to the directory from a document opened as index.html', async () => {
    expect(scopeOf(SCOPE + 'index.html')).toBe(SCOPE);
    expect(scopeOf(SCOPE + 'index.html?fresh=1#x')).toBe(SCOPE);
    const t = environment({ baseURI: SCOPE + 'index.html' });
    expect(await reloadToUpdate(t.env, 46)).toBe('reloading');
    expect(t.env.fetch).toHaveBeenCalledWith(SCOPE + '?fresh=1', expect.anything());
    expect(t.env.replace).toHaveBeenCalledWith(SCOPE + '?fresh=1');
    expect(t.registrations[2]?.unregister).toHaveBeenCalledOnce();
  });

  it('works at the origin root', async () => {
    const t = environment({ baseURI: ORIGIN + '/', scopes: [ORIGIN + '/', ORIGIN + '/other/'], fetched: response(shell(['/' + NEW_JS])),
      cacheKeys: [prefix(ORIGIN + '/') + 'v1', prefix(ORIGIN + '/other/') + 'v1', 'another-web-app'] });
    expect(await reloadToUpdate(t.env, 46)).toBe('reloading');
    expect(t.registrations[0]?.unregister).toHaveBeenCalledOnce();
    expect(t.registrations[1]?.unregister).not.toHaveBeenCalled();
    expect(t.env.caches.delete.mock.calls.map(([key]) => key)).toEqual([prefix(ORIGIN + '/') + 'v1']);
  });
});

describe('the update attempt flag', () => {
  it('matches only the same save version, and clears', () => {
    const values = new Map<string, string>([[UPDATE_ATTEMPT_KEY, '46']]);
    const session = { getItem: (key: string) => values.get(key) ?? null, setItem: () => undefined, removeItem: (key: string) => { values.delete(key); } };
    expect(attemptedUpdate(session, 46)).toBe(true);
    expect(attemptedUpdate(session, 47)).toBe(false);
    clearUpdateAttempt(session);
    expect(values.has(UPDATE_ATTEMPT_KEY)).toBe(false);
    expect(attemptedUpdate(session, 46)).toBe(false);
  });

  it('treats unavailable session storage as no attempt and never throws', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined, removeItem: () => { throw new Error('denied'); } };
    expect(attemptedUpdate(broken, 46)).toBe(false);
    expect(attemptedUpdate(undefined, 46)).toBe(false);
    expect(() => { clearUpdateAttempt(broken); clearUpdateAttempt(undefined); }).not.toThrow();
  });
});

describe('withoutFresh', () => {
  it('drops only the fresh parameter, and reports nothing to change without it', () => {
    expect(withoutFresh(SCOPE + '?fresh=1')).toBe(SCOPE);
    expect(withoutFresh(SCOPE + '?a=2&fresh=1#top')).toBe(SCOPE + '?a=2#top');
    expect(withoutFresh(SCOPE)).toBeNull();
    expect(withoutFresh(SCOPE + '?a=2')).toBeNull();
  });
});
