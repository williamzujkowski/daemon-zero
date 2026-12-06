/** Exercise the production website through fresh, saved, and disconnected browser sessions. */
import { expect, test, type Page } from '@playwright/test';
import { dismissBoot, fixtureCode, openSave } from './helpers';

async function terminal(page: Page): Promise<void> {
  await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
}

async function importFixture(page: Page, name: string): Promise<void> {
  await openSave(page);
  const code = fixtureCode(name);
  const input = page.getByTestId('save-code');
  await input.fill(code);
  await expect(input).toHaveValue(code);
  await page.getByTestId('save-import').click();
  await page.getByTestId('save-import-confirm').click();
  await dismissBoot(page);
}

async function installed(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(async () => {
    const { navigator } = globalThis as unknown as { navigator: { serviceWorker: {
      getRegistration(): Promise<{ active?: { state: string } } | undefined>;
    } } };
    return (await navigator.serviceWorker.getRegistration())?.active?.state;
  }), { message: 'the browser has a complete offline build', timeout: 10_000 }).toBe('activated');
}

test('the production website publishes an installable manifest on its own path', async ({ page, request }) => {
  await page.goto('./');
  const base = new URL(page.url());
  const manifest = page.locator('link[rel="manifest"]');
  await expect(manifest).toHaveCount(1);
  const href = await manifest.getAttribute('href');
  if (!href) throw new Error('Expected a manifest link');
  const url = new URL(href, base);
  expect(url.pathname.startsWith(base.pathname)).toBe(true);
  const response = await request.get(url.href);
  expect(response.ok()).toBe(true);
  const session = await page.context().newCDPSession(page);
  const parsed = await session.send('Page.getAppManifest');
  expect(parsed.errors).toEqual([]);
  await session.detach();
  const info = await response.json() as { name: string; display: string; start_url: string; scope: string; icons: { sizes: string; src: string }[] };
  expect(info).toMatchObject({ name: 'DAEMON // 0', display: 'standalone' });
  expect(new URL(info.scope, url).href).toBe(base.href);
  expect(new URL(info.start_url, url).href).toBe(base.href);
  expect(info.icons.map(({ sizes }) => sizes)).toEqual(['192x192', '512x512']);
  for (const icon of info.icons) {
    const iconResponse = await request.get(new URL(icon.src, url).href);
    expect(iconResponse.ok()).toBe(true);
    const png = await iconResponse.body();
    const size = Number.parseInt(icon.sizes, 10);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
});

test('closing and returning offline restores the paused save', async ({ page, context }) => {
  await page.goto('./');
  const base = page.url();
  await terminal(page);
  await installed(page);
  await importFixture(page, 'corporate-insolvent');
  await expect(page.getByTestId('insolvency-warning')).toBeVisible();
  await page.getByTestId('menu-open').click();
  await page.getByTestId('menu-pause').click();
  await expect(page.getByTestId('menu-pause')).toHaveText('[ RESUME ]');
  await page.getByRole('button', { name: /^Close/i }).first().click();
  await expect(page.getByTestId('run-paused')).toBeVisible();
  const time = await page.getByTestId('sim-time').textContent();
  await page.close();

  await context.setOffline(true);
  const reopened = await context.newPage();
  const navigation = await reopened.goto(base);
  expect(navigation?.fromServiceWorker()).toBe(true);
  await terminal(reopened);
  await expect(reopened.getByTestId('run-paused')).toBeVisible();
  await expect(reopened.getByTestId('sim-time')).toHaveText(time ?? '');
  await expect(reopened.getByTestId('insolvency-warning')).toBeVisible();
});

test('the offline launch preserves an existing ending and its readable account', async ({ page, context }) => {
  await page.goto('./');
  const base = page.url();
  await terminal(page);
  await installed(page);
  await importFixture(page, 'ending-stewardship');
  await expect(page.getByTestId('ending-screen')).toBeVisible();
  const title = await page.getByTestId('ending-title').textContent();
  await page.close();

  await context.setOffline(true);
  const reopened = await context.newPage();
  await reopened.goto(base);
  await expect(reopened.getByTestId('ending-screen')).toBeVisible();
  await expect(reopened.getByTestId('ending-title')).toHaveText(title ?? '');
  await expect(reopened.locator('#boot')).toBeHidden();
});
