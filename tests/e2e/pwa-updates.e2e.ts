/** Exercise real browser service-worker updates against successive copies of the same production export. */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { URL } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';

const execute = promisify(execFile);
const base = process.env.DAEMON_WEB_BASE_PATH || '';
const scope = base + '/';
const staticPrefix = scope + '_expo/static/';

async function buildFixtures(scratch: string) {
  const production = resolve('dist' + base);
  const original = await readFile(join(production, 'index.html'), 'utf8');
  const script = 'document.documentElement.dataset.offlineProbe = "updated";';
  const hash = createHash('sha256').update(script).digest('hex');
  const changedAsset = `_expo/static/js/web/update-${hash}.js`;
  const packager = join(scratch, 'prepare-web-offline.ts');
  await copyFile('scripts/prepare-web-offline.ts', packager);
  await writeFile(join(scratch, 'web-service-worker.mjs'),
    (await readFile('scripts/web-service-worker.mjs', 'utf8')) + '\n// A policy-only release, with identical application assets.\n');
  const alternate = join(scratch, 'release-two');
  await cp(join(production, '_expo'), join(alternate, '_expo'), { recursive: true });
  await writeFile(join(alternate, 'index.html'), original);
  await execute(process.execPath, ['--import', 'tsx', packager, alternate]);
  const policyOnly = await readFile(join(alternate, 'service-worker.js'));
  await writeFile(join(alternate, changedAsset), script);
  await writeFile(join(alternate, 'index.html'), original.replace('</head>', `  <script defer src="./${changedAsset}"></script>\n</head>`)
    .replace('<title>DAEMON // 0</title>', '<title>DAEMON // 0 update fixture</title>'));
  await execute(process.execPath, ['--import', 'tsx', packager, alternate]);
  return { production, alternate, policyOnly, changedAsset };
}

function mime(path: string): string {
  if (path.endsWith('.js')) return 'text/javascript';
  if (path.endsWith('.css')) return 'text/css';
  return 'text/html; charset=utf-8';
}

async function deployServer(artifacts: Awaited<ReturnType<typeof buildFixtures>>) {
  let version: 'original' | 'incomplete' | 'updated' = 'original';
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (!path.startsWith(scope)) { response.writeHead(404).end(); return; }
    const asset = path.slice(scope.length) || 'index.html';
    if (!['index.html', 'service-worker.js'].includes(asset) && !/^_expo\/static\/(?:[\w-]+\/)*[\w-]+\.(js|css)$/.test(asset)) {
      response.writeHead(404).end();
      return;
    }
    requests.push(path);
    response.setHeader('Cache-Control', path.startsWith(staticPrefix) ? 'public, max-age=600' : 'no-cache');
    response.setHeader('Content-Type', mime(asset));
    if (version === 'incomplete' && asset === 'service-worker.js') { response.end(artifacts.policyOnly); return; }
    if (version === 'incomplete' && asset === 'index.html') { response.end('<p>Partial deployment</p>'); return; }
    const directory = version === 'updated' ? artifacts.alternate : artifacts.production;
    void readFile(join(directory, asset)).then((bytes) => response.end(bytes), () => response.writeHead(404).end());
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a local HTTP test port');
  return { server, requests, url: `http://127.0.0.1:${address.port}${scope}`, deploy: (release: typeof version) => { version = release; } };
}

function waitForUpdate(page: Page): Promise<string> {
  return page.evaluate(async () => {
    interface Observable {
      readonly state: string;
      addEventListener(type: string, callback: () => void): void;
    }
    const browser = globalThis as unknown as { navigator: { serviceWorker: { getRegistration(): Promise<{
      installing?: Observable;
      update(): Promise<object>;
      addEventListener(name: string, callback: () => void, options: { once: boolean }): void;
    } | undefined> } } };
    const registration = await browser.navigator.serviceWorker.getRegistration();
    if (!registration) throw new Error('Expected the original release to be installed');
    const result = new Promise<string>((done) => {
      registration.addEventListener('updatefound', () => {
        const next = registration.installing;
        const report = () => {
          if (next && (next.state === 'installed' || next.state === 'redundant')) done(next.state);
        };
        next?.addEventListener('statechange', report);
        report();
      }, { once: true });
    });
    await registration.update();
    return result;
  });
}

test('a failed update keeps the old build, and a good update downloads only new executable files', async ({ page, context }, info) => {
  test.skip(info.project.name === 'desktop', 'The update lifecycle uses one Chromium run per export path.');
  const scratch = await mkdtemp(join(tmpdir(), 'daemon-web-update-'));
  let server: Awaited<ReturnType<typeof deployServer>> | undefined;
  try {
    const artifacts = await buildFixtures(scratch);
    server = await deployServer(artifacts);
    const { requests, url } = server;
    await page.goto(url);
    await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
    await page.evaluate(async () => {
      const browser = globalThis as unknown as { navigator: { serviceWorker: { ready: Promise<object> } };
        caches: { open(name: string): Promise<object> }; };
      await browser.navigator.serviceWorker.ready;
      await browser.caches.open('another-web-app');
    });
    const cold = requests.filter((path) => path.startsWith(staticPrefix));
    const entry = cold.find((path) => /\/index-[\da-f]+\.js$/.test(path));
    expect(entry).toBeDefined();
    expect(cold.filter((path) => path === entry)).toHaveLength(1);
    expect(cold.filter((path) => /\/(audioPlayer|Haptics)-/.test(path))).toEqual([]);
    requests.length = 0;
    const warm = await page.reload();
    expect(warm?.fromServiceWorker()).toBe(true);
    expect(requests.filter((path) => path.startsWith(staticPrefix))).toEqual([]);

    server.deploy('incomplete');
    expect(await waitForUpdate(page)).toBe('redundant');
    await context.setOffline(true);
    await page.reload();
    await expect(page).toHaveTitle('DAEMON // 0');
    await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
    await context.setOffline(false);

    requests.length = 0;
    server.deploy('updated');
    expect(await waitForUpdate(page)).toBe('installed');
    expect(requests.filter((path) => path.startsWith(staticPrefix))).toEqual([scope + artifacts.changedAsset]);
    await expect(page).toHaveTitle('DAEMON // 0');
    const recovery = await context.newPage();
    await recovery.goto(url + '?fresh=1');
    await expect(recovery).toHaveTitle('DAEMON // 0 update fixture');
    await recovery.close();
    await page.close();

    await context.setOffline(true);
    await expect(async () => {
      const reopened = await context.newPage();
      try {
        await reopened.goto(url);
        await expect(reopened).toHaveTitle('DAEMON // 0 update fixture', { timeout: 500 });
        await expect(reopened.locator('html')).toHaveAttribute('data-offline-probe', 'updated');
        await expect(reopened.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
      } finally {
        await reopened.close();
      }
    }).toPass({ timeout: 8000 });

    await context.setOffline(false);
    const online = await context.newPage();
    await online.goto(url);
    const otherCachePreserved = await online.evaluate(async () => {
      const browser = globalThis as unknown as { caches: { keys(): Promise<string[]>; delete(key: string): Promise<boolean> } };
      const names = await browser.caches.keys();
      for (const name of names) if (name.startsWith('daemon-zero-offline:')) await browser.caches.delete(name);
      return names.includes('another-web-app');
    });
    expect(otherCachePreserved).toBe(true);
    await online.reload();
    await expect(online).toHaveTitle('DAEMON // 0 update fixture');
    await expect(online.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  } finally {
    server?.server.closeAllConnections();
    await new Promise<void>((done) => server ? server.server.close(() => done()) : done());
    await rm(scratch, { recursive: true, force: true });
  }
});
