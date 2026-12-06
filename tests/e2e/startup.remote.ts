/** Probes the actual deployed startup document, then measures a clean un-intercepted weak load. */
import { createHash } from 'node:crypto';
import { expect, test, type Page, type Response } from '@playwright/test';

const BOOT = '#boot';
const ENTRY = /\/_expo\/static\/js\/web\/index-[^/]+\.js$/;
const AUDIO_CHUNK = /\/audioPlayer-[^/]+\.js$/;
const MEDIA = /\.mp3$/;
const expectedEntry: unknown = process.env.DAEMON_EXPECTED_WEB_ENTRY;
const expectedDocument: unknown = process.env.DAEMON_EXPECTED_WEB_DOCUMENT;
const verifyPublished = process.env.DAEMON_VERIFY_PUBLISHED_STARTUP === '1';
if (verifyPublished && (typeof expectedEntry !== 'string' || !ENTRY.test(expectedEntry) ||
    typeof expectedDocument !== 'string' || !/^[a-f0-9]{64}$/.test(expectedDocument))) {
  throw new Error('Published startup verification requires the exported entry pathname and HTML SHA-256');
}
const WEAK = { offline: false, latency: 400, downloadThroughput: 12500, uploadThroughput: 12500 };

function isEntry(url: string): boolean { return ENTRY.test(new URL(url).pathname); }

async function expectUsable(page: Page): Promise<void> {
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false', { timeout: 90_000 });
  await expect(page.getByRole('button', { name: /execute clock cycle/i })).toBeEnabled();
  await expect(page.locator(BOOT)).toBeHidden();
}

async function verifyDocument(page: Page, response: Response | null) {
  if (!response?.ok()) throw new Error('Could not load the deployed startup document');
  const documentHash = createHash('sha256').update(await response.body()).digest('hex');
  expect(documentHash, 'exact deployed startup HTML').toBe(expectedDocument);
  const scripts = await Promise.all((await page.locator('script[src]').all()).map((script) => script.getAttribute('src')));
  const entries = scripts.flatMap((source) => source === null ? [] : [new URL(source, page.url())]).filter((url) => isEntry(url.href));
  expect(entries).toHaveLength(1);
  const path = entries[0]?.pathname ?? '';
  expect(path.startsWith('/daemon-zero/')).toBe(true);
  expect(path).toBe(expectedEntry);
  return { entry: path, documentHash };
}

test('the published document tells players it is loading while its entry is held', async ({ page }, info) => {
  test.skip(info.project.name !== 'remote-phone' || !verifyPublished, 'requires the checkout-bound Pages startup workflow');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => isEntry(url.href), async (route) => { await gate; await route.continue(); });
  try {
    const response = await page.goto('./', { waitUntil: 'commit' });
    await verifyDocument(page, response);
    await expect(page.locator(BOOT).getByRole('status')).toBeVisible();
    await page.screenshot({ path: info.outputPath('published-held-entry.png') });
  } finally { release(); }
  await expectUsable(page);
});

test('the published game becomes usable on a cold weak connection before loading optional media', async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name !== 'remote-phone' || !verifyPublished, 'requires the checkout-bound Pages startup workflow');
  test.setTimeout(150_000);
  const cdp = await context.newCDPSession(page);
  const origin = new URL(baseURL ?? '').origin;
  const problems: string[] = [];
  const requests: string[] = [];
  const entry = page.waitForResponse((response) => isEntry(response.url()), { timeout: 90_000 });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (entry) => { if (entry.type() === 'warning' || entry.type() === 'error') problems.push(entry.text()); });
  page.on('requestfailed', (request) => problems.push(request.url() + ' ' + String(request.failure()?.errorText)));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin && /^https?:$/.test(url.protocol)) problems.push('Third-party request ' + url.href);
    requests.push(url.pathname);
  });
  page.on('response', (response) => { if (response.status() >= 400) problems.push(String(response.status()) + ' ' + response.url()); });
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', WEAK);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  const document = await page.goto('./', { waitUntil: 'commit', timeout: 90_000 });
  await expect(page.locator(BOOT).getByRole('status')).toBeVisible();
  await expectUsable(page);
  const build = await verifyDocument(page, document);
  expect((await entry).ok()).toBe(true);
  expect(requests.filter((path) => AUDIO_CHUNK.test(path) || MEDIA.test(path))).toEqual([]);
  const evidence = await page.evaluate(() => {
    const all = performance.getEntries();
    const entries = all.filter((item) => ['navigation', 'resource'].includes(item.entryType)) as PerformanceResourceTiming[];
    return { usableMs: performance.now(), resources: entries.map((item) => ({
      url: new URL(item.name).pathname, durationMs: item.duration, encoded: item.encodedBodySize, decoded: item.decodedBodySize,
    })), paints: all.filter((item) => ['paint'].includes(item.entryType)).map((item) => ({ name: item.name, ms: item.startTime })) };
  });
  const media = page.waitForResponse((response) => MEDIA.test(new URL(response.url()).pathname), { timeout: 30_000 });
  await page.getByRole('button', { name: /execute clock cycle/i }).click();
  await expect(page.getByTestId('manual-feedback')).toHaveText('Manual instructions committed: 1');
  const response = await media;
  expect(response.ok()).toBe(true);
  expect(requests.some((path) => AUDIO_CHUNK.test(path))).toBe(true);
  const selected = new URL(response.url());
  const site = new URL(page.url());
  expect(selected.origin).toBe(site.origin);
  expect(selected.pathname.startsWith('/daemon-zero/assets/')).toBe(true);
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
  expect(problems).toEqual([]);
  const report = { browser: context.browser()?.version(), profile: WEAK, cpu: 2, ...build, evidence, firstSelectedMedia: selected.pathname };
  const json = JSON.stringify(report);
  process.stdout.write('Published cold startup ' + json + '\n');
  await info.attach('published-cold-startup.json', { contentType: 'application/json', body: json });
  await page.screenshot({ path: info.outputPath('published-game.png') });
});

test('the published version is installable and reopens from its own offline cache', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'remote-phone' || !verifyPublished, 'requires the checkout-bound Pages startup workflow');
  const document = await page.goto('./');
  await verifyDocument(page, document);
  await expectUsable(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  const protocol = await context.newCDPSession(page);
  const manifest = await protocol.send('Page.getAppManifest');
  expect(manifest.errors).toEqual([]);
  expect(new URL(manifest.url).pathname).toBe('/daemon-zero/manifest.webmanifest');
  await protocol.detach();
  await page.evaluate(async () => {
    const browser = globalThis as unknown as { navigator: { serviceWorker: { ready: Promise<object> } } };
    await browser.navigator.serviceWorker.ready;
  });
  const address = page.url();
  await page.close();
  await context.setOffline(true);
  const reopened = await context.newPage();
  const offline = await reopened.goto(address);
  expect(offline?.fromServiceWorker()).toBe(true);
  await verifyDocument(reopened, offline);
  await expectUsable(reopened);
});
