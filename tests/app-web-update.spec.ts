/**
 * #736 "[ UPDATE ]" (spec revision 4 section 4 as amended by revision 5 D1-D3): probe the network shell,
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
const HELD = { saveVersion: 46, versionKind: 'game' } as const;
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
    await reloadToUpdate(t.env, HELD);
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
    expect(await reloadToUpdate(t.env, HELD)).toBe('unreachable');
    nothingCleared(t);
  });

  it('is unreachable when the body cannot be read', async () => {
    const t = environment({ fetched: { ...response(''), text: () => Promise.reject(new Error('aborted')) } });
    expect(await reloadToUpdate(t.env, HELD)).toBe('unreachable');
    nothingCleared(t);
  });

  it('reports the newest version when the shell names only files the document has, written relative or absolute', async () => {
    for (const files of [[OLD_JS, CSS], ['./' + OLD_JS], ['/daemon-zero/' + OLD_JS, SCOPE + CSS]]) {
      const t = environment({ fetched: response(shell(files)) });
      expect(await reloadToUpdate(t.env, HELD)).toBe('newest');
      nothingCleared(t);
      expect(t.env.caches.match).not.toHaveBeenCalled();
    }
  });

  it('ignores lazily loaded chunks the running page has beyond the shell', async () => {
    const t = environment({ running: [OLD_JS, CSS, '_expo/static/js/web/lazy-aaaaaaaaaaaaaaaa.js'], fetched: response(shell([OLD_JS])) });
    expect(await reloadToUpdate(t.env, HELD)).toBe('newest');
  });

  it('on a different build clears only this scope, records the attempt and reloads the shell URL', async () => {
    const t = environment();
    expect(await reloadToUpdate(t.env, HELD)).toBe('reloading');
    const [parent, sibling, exact] = t.registrations;
    expect(parent?.unregister).not.toHaveBeenCalled();
    expect(sibling?.unregister).not.toHaveBeenCalled();
    expect(exact?.unregister).toHaveBeenCalledOnce();
    expect(t.env.caches.delete.mock.calls.map(([key]) => key).sort()).toEqual([prefix(SCOPE) + 'new', prefix(SCOPE) + 'old']);
    expect(t.env.caches.match).not.toHaveBeenCalled();
    expect(t.session.get(UPDATE_ATTEMPT_KEY)).toBe('game:46');
    expect(t.env.replace).toHaveBeenCalledWith(SCOPE + '?fresh=1');
  });

  it('decides "different" from the document alone, with two release caches present', async () => {
    // The newer cache would match the network shell; reading it could call the build the same. Nothing reads it.
    const t = environment({ cacheKeys: [prefix(SCOPE) + 'older', prefix(SCOPE) + 'newer-equals-network'] });
    expect(await reloadToUpdate(t.env, HELD)).toBe('reloading');
    expect(t.env.caches.match).not.toHaveBeenCalled();
  });

  it('still reloads when unregistering, listing or deleting caches, or recording the attempt fails', async () => {
    const t = environment();
    for (const registration of t.registrations) registration.unregister.mockImplementation(() => Promise.reject(new Error('no')));
    t.env.caches.delete.mockImplementation(() => Promise.reject(new Error('no')));
    t.env.session.setItem.mockImplementation(() => { throw new Error('quota'); });
    expect(await reloadToUpdate(t.env, HELD)).toBe('reloading');
    expect(t.env.replace).toHaveBeenCalledOnce();
    const u = environment();
    u.env.caches.keys.mockImplementation(() => Promise.reject(new Error('no')));
    u.env.serviceWorker.getRegistrations.mockImplementation(() => Promise.reject(new Error('no')));
    expect(await reloadToUpdate(u.env, HELD)).toBe('reloading');
    expect(u.env.replace).toHaveBeenCalledOnce();
    const bare = environment();
    expect(await reloadToUpdate({ ...bare.env, caches: undefined, serviceWorker: undefined, session: undefined }, HELD)).toBe('reloading');
    expect(bare.env.replace).toHaveBeenCalledOnce();
  });

  it('resolves the scope and the reload target to the directory from a document opened as index.html', async () => {
    expect(scopeOf(SCOPE + 'index.html')).toBe(SCOPE);
    expect(scopeOf(SCOPE + 'index.html?fresh=1#x')).toBe(SCOPE);
    const t = environment({ baseURI: SCOPE + 'index.html' });
    expect(await reloadToUpdate(t.env, HELD)).toBe('reloading');
    expect(t.env.fetch).toHaveBeenCalledWith(SCOPE + '?fresh=1', expect.anything());
    expect(t.env.replace).toHaveBeenCalledWith(SCOPE + '?fresh=1');
    expect(t.registrations[2]?.unregister).toHaveBeenCalledOnce();
  });

  it.each([
    ['unquoted', (file: string) => file.endsWith('.css') ? `<link rel=stylesheet href=${file}>` : `<script src=${file} defer></script>`],
    ['unquoted and closing the tag at once', (file: string) => file.endsWith('.css') ? `<link href=${file}>` : `<script src=${file}></script>`],
    ['spaced around "="', (file: string) => file.endsWith('.css') ? `<link href = "${file}">` : `<script src= '${file}'></script>`],
    ['upper-case', (file: string) => file.endsWith('.css') ? `<LINK HREF=${file}>` : `<SCRIPT SRC="${file}"></SCRIPT>`],
  ])('reads %s src and href attributes (#747)', async (_name, tag) => {
    const page = (files: string[]) => '<!doctype html><html><head><script data-daemon-offline>/* register */</script>' +
      files.map(tag).join('') + '</head><body></body></html>';
    const different = environment({ fetched: response(page(['/daemon-zero/' + NEW_JS, '/daemon-zero/' + CSS])) });
    expect(await reloadToUpdate(different.env, HELD)).toBe('reloading');
    const same = environment({ fetched: response(page(['/daemon-zero/' + OLD_JS, '/daemon-zero/' + CSS])) });
    expect(await reloadToUpdate(same.env, HELD)).toBe('newest');
    nothingCleared(same);
  });

  it.each([
    ['an empty unquoted value', '<script src= ></script><link href=>'],
    // The src is a whole new-build file; only dropping the tag that never closes keeps it from being read (#757).
    ['a tag whose later attribute quote never closes', '<script src="/daemon-zero/' + NEW_JS + '" data-x="open></script></head></html>'],
    ['a value that is only a quote mark', '<script src=\'></script>'],
  ])('stays unreachable for %s, and clears nothing', async (_name, tags) => {
    const t = environment({ fetched: response('<html><head><script data-daemon-offline></script>' + tags + '</head></html>') });
    expect(await reloadToUpdate(t.env, HELD)).toBe('unreachable');
    nothingCleared(t);
  });

  it.each([
    ['a comment', `<!-- <script src="/daemon-zero/${NEW_JS}"></script> src=/daemon-zero/${NEW_JS} -->`],
    ['inline script text', `<script>const tag = "<script src='/daemon-zero/${NEW_JS}'>"; next.src = "/daemon-zero/${NEW_JS}";</script>`],
    ['an inline script that opens an HTML comment', `<script><!-- document.write('<script src="/daemon-zero/${NEW_JS}"></script>') --></script>`],
    ['style text', `<style>/* href=/daemon-zero/${NEW_JS} */</style>`],
    ['noscript text', `<noscript><script src="/daemon-zero/${NEW_JS}"></script></noscript>`],
    ['body text', `<p>src=/daemon-zero/${NEW_JS} and href="/daemon-zero/${NEW_JS}"</p>`],
    ['a tag the document is not compared on', `<a href="/daemon-zero/${NEW_JS}">x</a><img src=/daemon-zero/${NEW_JS}>`],
  ])('reads a same-build shell with a new-build path in %s as the newest, and clears nothing (#757)', async (_name, text) => {
    const page = '<!doctype html><html><head><script data-daemon-offline>/* register */</script>' +
      `<script src="/daemon-zero/${OLD_JS}" defer></script><link rel="stylesheet" href="/daemon-zero/${CSS}">` + text + '</head><body></body></html>';
    const t = environment({ fetched: response(page) });
    expect(await reloadToUpdate(t.env, HELD)).toBe('newest');
    nothingCleared(t);
  });

  it.each([
    ['after the entry script', `<script src="/daemon-zero/${OLD_JS}" defer></script><base href="/elsewhere/">`],
    ['before the entry script', `<base href="/elsewhere/"><script src="/daemon-zero/${OLD_JS}" defer></script>`],
    ['after another stop', `<script src="/daemon-zero/${OLD_JS}" defer></script><svg></svg><base href="/elsewhere/">`],
  ])('reads a same-build shell with a <base href> %s as unreachable, and clears nothing (#827)', async (_name, tags) => {
    // The running document resolves every script and link against its base, wherever the <base> sits; the reader
    // resolves against the scope, so a read reference would be missing from the running set: a false new build.
    const page = '<!doctype html><html><head><script data-daemon-offline>/* register */</script>' + tags + '</head><body></body></html>';
    const t = environment({ fetched: response(page), running: [ORIGIN + '/elsewhere/daemon-zero/' + OLD_JS] });
    expect(await reloadToUpdate(t.env, HELD)).toBe('unreachable');
    nothingCleared(t);
  });

  it('reads past a link whose href holds "&", so a same-build shell still reads as the newest (#827)', async () => {
    const page = '<!doctype html><html><head><script data-daemon-offline>/* register */</script>' +
      '<link rel="stylesheet" href="https://fonts.example/css2?family=X&amp;display=swap">' +
      `<script src="/daemon-zero/${OLD_JS}" defer></script></head><body></body></html>`;
    const same = environment({ fetched: response(page) });
    expect(await reloadToUpdate(same.env, HELD)).toBe('newest');
    nothingCleared(same);
    const different = environment({ fetched: response(page.replace(OLD_JS, NEW_JS)) });
    expect(await reloadToUpdate(different.env, HELD)).toBe('reloading');
  });

  it('works at the origin root', async () => {
    const t = environment({ baseURI: ORIGIN + '/', scopes: [ORIGIN + '/', ORIGIN + '/other/'], fetched: response(shell(['/' + NEW_JS])),
      cacheKeys: [prefix(ORIGIN + '/') + 'v1', prefix(ORIGIN + '/other/') + 'v1', 'another-web-app'] });
    expect(await reloadToUpdate(t.env, HELD)).toBe('reloading');
    expect(t.registrations[0]?.unregister).toHaveBeenCalledOnce();
    expect(t.registrations[1]?.unregister).not.toHaveBeenCalled();
    expect(t.env.caches.delete.mock.calls.map(([key]) => key)).toEqual([prefix(ORIGIN + '/') + 'v1']);
  });
});

describe('the update attempt flag', () => {
  const sessionOf = (values: Map<string, string>) => ({ getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } });

  it('matches only the same kind and number of save version, and clears', () => {
    const values = new Map<string, string>([[UPDATE_ATTEMPT_KEY, 'game:46']]);
    const session = sessionOf(values);
    expect(attemptedUpdate(session, HELD)).toBe(true);
    expect(attemptedUpdate(session, { saveVersion: 47, versionKind: 'game' })).toBe(false);
    expect(attemptedUpdate(session, { saveVersion: 46, versionKind: 'envelope' })).toBe(false);
    clearUpdateAttempt(session);
    expect(values.has(UPDATE_ATTEMPT_KEY)).toBe(false);
    expect(attemptedUpdate(session, HELD)).toBe(false);
  });

  it('keeps an envelope version and a game schema version with the same number apart (#747)', async () => {
    // Before #747 both were stored as the bare number, so a reload for envelope v3 read as one for schema 3.
    const t = environment();
    expect(await reloadToUpdate(t.env, { saveVersion: 3, versionKind: 'envelope' })).toBe('reloading');
    const session = sessionOf(t.session);
    expect(t.session.get(UPDATE_ATTEMPT_KEY)).toBe('envelope:3');
    expect(attemptedUpdate(session, { saveVersion: 3, versionKind: 'envelope' })).toBe(true);
    expect(attemptedUpdate(session, { saveVersion: 3, versionKind: 'game' })).toBe(false);
  });

  it.each([
    ['a bare number from the #746 build', '46'],
    ['an unknown kind', 'schema:46'],
    ['a tag with no number', 'game:'],
    ['a padded number', 'game: 46'],
    ['a longer value with the tag inside it', 'xgame:46'],
    ['junk', '{"saveVersion":46}'],
  ])('reads %s as no attempt', (_name, stored) => {
    const session = sessionOf(new Map([[UPDATE_ATTEMPT_KEY, stored]]));
    expect(attemptedUpdate(session, HELD)).toBe(false);
  });

  it('treats unavailable session storage as no attempt and never throws', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined, removeItem: () => { throw new Error('denied'); } };
    expect(attemptedUpdate(broken, HELD)).toBe(false);
    expect(attemptedUpdate(undefined, HELD)).toBe(false);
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
