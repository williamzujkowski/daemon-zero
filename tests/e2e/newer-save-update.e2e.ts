/**
 * #736 E2 and E3 with the service worker ON, on a test-owned server in front of the production export (root or
 * the Pages base path). E2: "Reload to update" bypasses the worker and a 10-minute HTTP-cached shell, lands on a
 * renamed-bundle shell B, clears only this scope (dummy workers at the parent and a sibling scope survive, as do
 * foreign caches), keeps the save byte for byte, and strips `fresh`. E3: offline, a 404 and a non-game 200 each
 * leave everything as it was.
 */
/* eslint-disable security/detect-non-literal-fs-filename -- The server reads only files under the test's export directory, checked below. */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, normalize, resolve, sep } from 'node:path';
import { URL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { CONTENT } from '../../src/content';
import { importSave, SCHEMA_VERSION, serialize } from '../../src/engine';
import { NEWER_SAVE_TEXT as T } from '../../src/ui/newerSaveText';
import { fixtureCode } from './helpers';

const base = process.env.DAEMON_WEB_BASE_PATH || '';
const scopePath = base + '/';
const SAVE_KEY = 'daemon-zero.save.v1';
const NEW_HASH = 'b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0';
const DUMMY = '/* #736 test: a foreign worker that must survive. */';
type Mode = 'A' | 'B' | 'not-found' | 'portal';

function newerSave(): string {
  const game = { ...JSON.parse(serialize(importSave(fixtureCode('guest-skimmer'), CONTENT))) as object, schemaVersion: SCHEMA_VERSION + 1 };
  return JSON.stringify({ version: 2, savedAtMs: 1_800_000_000_000, paused: false, game: JSON.stringify(game) });
}

function mime(path: string): string {
  if (path.endsWith('.js')) return 'text/javascript';
  if (path.endsWith('.css')) return 'text/css';
  if (path.endsWith('.json') || path.endsWith('.webmanifest')) return 'application/json';
  if (path.endsWith('.png')) return 'image/png';
  return path.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
}

async function startServer() {
  const directory = resolve('dist' + base);
  const shellA = await readFile(join(directory, 'index.html'), 'utf8');
  const entry = /src="([^"]*\/_expo\/static\/js\/web\/index-[\da-f]+\.js)"/.exec(shellA)?.[1];
  if (entry === undefined) throw new Error('The export has no entry script');
  const renamed = entry.replace(/index-[\da-f]+\.js$/, `index-${NEW_HASH}.js`);
  const shellB = shellA.replace(entry, renamed).replace('<html lang="en"', '<html lang="en" data-shell="B"');
  const state = { mode: 'A' as Mode, documents: [] as string[] };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const send = (status: number, type: string, body: string | Buffer, cache = 'no-cache') => {
      response.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache }).end(body);
    };
    if (url.pathname === '/dummy-sw.js' || url.pathname === '/other/dummy-sw.js') { send(200, 'text/javascript', DUMMY); return; }
    if (!url.pathname.startsWith(scopePath)) { send(404, 'text/plain', 'not found'); return; }
    const asset = decodeURIComponent(url.pathname.slice(scopePath.length)) || 'index.html';
    if (asset === 'index.html') {
      state.documents.push(url.search);
      const fresh = url.searchParams.get('fresh') === '1';
      if (fresh && state.mode === 'not-found') { send(404, 'text/html', '<h1>Not found</h1>'); return; }
      if (fresh && state.mode === 'portal') { send(200, 'text/html', '<html><body>Sign in to continue</body></html>'); return; }
      // Pages sends a 10-minute cache lifetime on the document; the reload must not be served from it.
      send(200, 'text/html; charset=utf-8', state.mode === 'B' ? shellB : shellA, 'max-age=600');
      return;
    }
    if (state.mode === 'B' && asset === 'service-worker.js') { send(404, 'text/plain', 'gone'); return; }
    const file = asset === renamed.slice(scopePath.length) ? entry.slice(scopePath.length) : asset;
    const path = normalize(join(directory, file));
    if (!path.startsWith(directory + sep)) { send(404, 'text/plain', 'not found'); return; }
    void readFile(path).then((bytes) => { send(200, mime(path), bytes); }, () => { send(404, 'text/plain', 'not found'); });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a local port');
  const origin = 'http://127.0.0.1:' + String(address.port);
  return { server, state, origin, url: origin + scopePath };
}

interface Snapshot { scopes: string[]; caches: string[]; save: string | null; backup: string | null }
function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(async () => {
    const browser = globalThis as unknown as { navigator: { serviceWorker: { getRegistrations(): Promise<{ scope: string }[]> } };
      caches: { keys(): Promise<string[]> }; localStorage: { getItem(key: string): string | null } };
    return {
      scopes: (await browser.navigator.serviceWorker.getRegistrations()).map((entry) => entry.scope).sort(),
      caches: (await browser.caches.keys()).sort(),
      save: browser.localStorage.getItem('daemon-zero.save.v1'),
      backup: browser.localStorage.getItem('daemon-zero.save.corrupt-backup'),
    };
  });
}

/** First visit with an ordinary run, so this scope's worker installs; then foreign workers and caches, then the newer save. */
async function installThenSeed(page: Page, site: Awaited<ReturnType<typeof startServer>>, raw: string): Promise<void> {
  await page.goto(site.url);
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  const foreign = ['another-web-app', 'daemon-zero-offline:' + encodeURIComponent(site.origin + '/other/') + ':v1'];
  await page.evaluate(async ({ parent, caches }) => {
    const browser = globalThis as unknown as { navigator: { serviceWorker: { ready: Promise<object>;
      register(url: string, options: { scope: string }): Promise<object> } }; caches: { open(name: string): Promise<object> };
      fetch(url: string): Promise<object> };
    await browser.navigator.serviceWorker.ready;
    await browser.navigator.serviceWorker.register('/other/dummy-sw.js', { scope: '/other/' });
    if (parent) await browser.navigator.serviceWorker.register('/dummy-sw.js', { scope: '/' });
    for (const name of caches) await browser.caches.open(name);
    // Puts shell A in the HTTP cache under the exact probe URL, for 10 minutes.
    await browser.fetch('./?fresh=1');
  }, { parent: base !== '', caches: foreign });
  await expect.poll(async () => (await snapshot(page)).scopes.length).toBe(base === '' ? 2 : 3);
  // Leave the game first: its pagehide checkpoint would otherwise write over the seeded save.
  await page.goto(site.origin + '/not-the-game');
  await page.evaluate(([key, value]) => {
    (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage.setItem(key, value);
  }, [SAVE_KEY, raw] as const);
}

test.describe('the newer-save reload with the offline worker on (#736)', () => {

  test('E2: reload reaches the network build past the worker and the HTTP cache, and clears only this scope', async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'one Chromium run per export path');
    const site = await startServer();
    try {
      const raw = newerSave();
      await installThenSeed(page, site, raw);
      const before = await snapshot(page);
      const ours = before.caches.filter((key) => key.startsWith('daemon-zero-offline:' + encodeURIComponent(site.url) + ':'));
      expect(ours.length).toBeGreaterThan(0);
      const warm = await page.goto(site.url);
      expect(warm?.fromServiceWorker()).toBe(true);
      await expect(page.getByTestId('newer-save-title')).toBeFocused();

      site.state.mode = 'B';
      site.state.documents.length = 0;
      await page.getByTestId('newer-save-reload').click();
      await expect(page.locator('html')).toHaveAttribute('data-shell', 'B');
      expect(site.state.documents).toContain('?fresh=1');
      await expect(page.getByTestId('newer-save-status')).toHaveText(T.stillOlder);
      await expect(page.getByTestId('newer-save-title')).toBeFocused();
      await expect.poll(() => page.url()).toBe(site.url);

      const parentScopes = base === '' ? [site.origin + '/other/'] : [site.origin + '/', site.origin + '/other/'];
      await expect.poll(async () => (await snapshot(page)).scopes).toEqual(parentScopes);
      const after = await snapshot(page);
      expect(after.caches).toEqual(before.caches.filter((key) => !ours.includes(key)));
      expect(after.caches).toContain('another-web-app');
      expect(after.save).toBe(raw);
      expect(after.backup).toBeNull();

      // Pressed again on shell B: the network has nothing newer, and the save is still untouched.
      await page.getByTestId('newer-save-reload').click();
      await expect(page.getByTestId('newer-save-status')).toHaveText(T.newest);
      await expect(page.getByTestId('newer-save-status')).toBeFocused();
      expect((await snapshot(page)).save).toBe(raw);
    } finally {
      site.server.closeAllConnections();
      await new Promise<void>((done) => { site.server.close(() => { done(); }); });
    }
  });

  test('E3: offline, a 404 and a non-game page are unreachable and change nothing', async ({ page, context }) => {
    test.skip(test.info().project.name !== 'phone', 'one Chromium run per export path');
    const site = await startServer();
    try {
      const raw = newerSave();
      await installThenSeed(page, site, raw);
      await page.goto(site.url);
      await expect(page.getByTestId('newer-save-screen')).toBeVisible();
      const before = await snapshot(page);
      let navigations = 0;
      page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations += 1; });
      for (const failure of ['offline', 'not-found', 'portal'] as const) {
        if (failure === 'offline') await context.setOffline(true);
        else site.state.mode = failure;
        await page.getByTestId('newer-save-reload').click();
        await expect(page.getByTestId('newer-save-status')).toHaveText(T.unreachable);
        await expect(page.getByTestId('newer-save-status')).toBeFocused();
        await context.setOffline(false);
        expect(await snapshot(page)).toEqual(before);
        expect(navigations).toBe(0);
        expect(page.url()).toBe(site.url);
      }
    } finally {
      site.server.closeAllConnections();
      await new Promise<void>((done) => { site.server.close(() => { done(); }); });
    }
  });
});
