import { expect, test, type Page } from '@playwright/test';
import { CONTENT } from '../../src/content';
import { importSave, serialize } from '../../src/engine';
import { fixtureCode, openSave } from './helpers';

const entryScript = /\/_expo\/static\/js\/web\/index-[\da-f]+\.js$/;
const startup = (page: Page) => page.locator('#boot');
const status = (page: Page) => startup(page).getByRole('status');
const key = 'daemon-zero.save.v1';

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { release, promise };
}

async function seedPaused(page: Page, fixture = 'corporate-insolvent', failRead = false) {
  const game = importSave(fixtureCode(fixture), CONTENT);
  const raw = JSON.stringify({ version: 2, savedAtMs: Date.now(), paused: true, game: serialize(game) });
  await page.addInitScript(({ key: saveKey, raw: save, fault }) => {
    if (!localStorage.getItem(saveKey)) localStorage.setItem(saveKey, save);
    if (!fault) return;
    const read = Reflect.get<typeof Storage.prototype, 'getItem'>(Storage.prototype, 'getItem');
    Storage.prototype.getItem = function (name) {
      if (this === localStorage && name === saveKey && sessionStorage.getItem('startup-read-recovered') === null) {
        throw new Error('Injected synchronous storage read failure');
      }
      return read.call(this, name);
    };
  }, { key, raw, fault: failRead });
  return { raw, game };
}

test('shows useful startup feedback while the production entry is held', async ({ page }) => {
  const release = deferred();
  const requested = deferred();
  if ((page.viewportSize()?.width ?? 0) < 500) await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.route(entryScript, async (route) => {
    requested.release();
    await release.promise;
    await route.continue();
  });

  try {
    await page.goto('./', { waitUntil: 'commit' });
    await requested.promise;
    await page.addStyleTag({ content: 'html { font-size: 200%; }' });
    await expect(status(page)).toHaveText(/Starting DAEMON \/\/ 0/, { timeout: 2500 });
    await expect(page.locator('#root')).toHaveAttribute('inert', '');
    await page.clock.fastForward(8_100);
    await expect(status(page)).toHaveText(/taking longer/);
    const retry = startup(page).getByRole('button', { name: 'Retry startup' });
    await expect(retry).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(retry).toBeFocused();
    expect(await startup(page).evaluate((node) => {
      const box = node as unknown as { scrollWidth: number; clientWidth: number };
      return box.scrollWidth <= box.clientWidth;
    })).toBe(true);
  } finally {
    release.release();
  }

  const terminal = page.getByTestId('terminal-screen');
  await expect(terminal).toBeVisible();
  await expect(terminal).toHaveAttribute('aria-busy', 'false');
  await expect(startup(page)).toBeHidden();
  await expect(page.locator('#root')).toBeFocused();
  await page.evaluate(() => {
    const host = globalThis as unknown as { dispatchEvent(event: object): void; Event: new (name: string) => object };
    host.dispatchEvent(new host.Event('daemon:startup-failed'));
    host.dispatchEvent(new host.Event('error'));
  });
  await expect(terminal).toBeVisible();
  await expect(startup(page)).toBeHidden();
});

test('explains an observed entry failure and reloads the same paused run after a keyboard retry', async ({ page }) => {
  await seedPaused(page);
  await page.route(entryScript, (route) => route.abort('failed'), { times: 1 });
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  await expect(status(page)).toHaveText(/DAEMON \/\/ 0 could not start/, { timeout: 2500 });
  const retry = startup(page).getByRole('button', { name: 'Retry startup' });
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('run-paused')).toBeVisible();
  await expect(page.getByTestId('insolvency-warning')).toBeVisible();
  await expect(startup(page)).toBeHidden();
  await page.getByTestId('menu-open').click();
  await expect(page.getByTestId('menu-pause')).toHaveText('[ RESUME ]');
});

test('a committed restored game wins after an early unhandled browser error', async ({ page }) => {
  const release = deferred();
  const requested = deferred();
  await page.route(entryScript, async (route) => {
    requested.release();
    await release.promise;
    await route.continue();
  });

  try {
    await page.goto('./', { waitUntil: 'commit' });
    await requested.promise;
    const report = async (filename: string) => page.evaluate((source) => {
      const host = globalThis as unknown as {
        dispatchEvent(event: object): void;
        ErrorEvent: new (name: string, init: { filename: string }) => object;
      };
      host.dispatchEvent(new host.ErrorEvent('error', { filename: source }));
    }, filename);
    await report('https://example.invalid/optional.js');
    await expect(status(page)).toHaveText(/Starting DAEMON/);
    await report('');
    await expect(status(page)).toHaveText(/could not start/);
  } finally {
    release.release();
  }

  await expect(page.getByTestId('terminal-screen')).toBeVisible();
  await expect(startup(page)).toBeHidden();
});

test('keeps recovery visible after the entry throws before React mounts', async ({ page }) => {
  await page.route(entryScript, (route) => route.fulfill({
    contentType: 'text/javascript', body: 'throw new Error("Injected startup exception")',
  }));
  await page.goto('./');
  await expect(status(page)).toHaveText(/could not start/);
});

test('keeps recovery visible when the restored terminal fails to render', async ({ page }) => {
  await page.addInitScript(() => {
    const host = globalThis as unknown as { Element: { prototype: { setAttribute(name: string, value: string): void } } };
    const original = Reflect.get<typeof host.Element.prototype, 'setAttribute'>(host.Element.prototype, 'setAttribute');
    host.Element.prototype.setAttribute = function (name, value) {
      if (name === 'data-testid' && value === 'terminal-screen') throw new Error('Injected terminal render failure');
      original.call(this, name, value);
    };
  });
  await page.goto('./');
  await expect(status(page)).toHaveText(/could not start/);
  await expect(startup(page).getByRole('button', { name: 'Retry startup' })).toBeVisible();
});

test('a commit-time DOM insertion failure leaves startup recovery visible', async ({ page }) => {
  await page.addInitScript(() => {
    interface HostNode {
      isConnected: boolean;
      matches?(selector: string): boolean;
      querySelector?(selector: string): object | null;
    }
    type Insert = (this: HostNode, node: HostNode, ...args: unknown[]) => HostNode;
    const host = globalThis as unknown as { Node: { prototype: Record<'appendChild' | 'insertBefore', Insert> } };
    for (const method of ['appendChild', 'insertBefore'] as const) {
      const insert = Reflect.get<typeof host.Node.prototype, typeof method>(host.Node.prototype, method);
      host.Node.prototype[method] = function (node, ...args) {
        const selector = '[data-testid="terminal-screen"][aria-busy="false"]';
        if (sessionStorage.getItem('startup-commit-recovered') === null && this.isConnected &&
          (node.matches?.(selector) || node.querySelector?.(selector))) {
          throw new Error('Injected host mutation failure in terminal ready commit');
        }
        return insert.call(this, node, ...args);
      };
    }
  });
  await page.goto('./');
  await expect(status(page)).toHaveText(/could not start/);
  const retry = startup(page).getByRole('button', { name: 'Retry startup' });
  await expect(retry).toBeVisible();
  await expect(page.locator('#root')).toHaveAttribute('inert', '');
  await expect(page.getByTestId('terminal-screen')).toHaveCount(0);
  await page.evaluate(() => { sessionStorage.setItem('startup-commit-recovered', 'yes'); });
  await retry.click();
  await expect(page.getByTestId('terminal-screen')).toBeVisible();
  await expect(startup(page)).toBeHidden();
});

test('hands off directly to a restored ending', async ({ page }) => {
  await seedPaused(page, 'ending-stewardship');
  await page.goto('./');
  await expect(page.getByTestId('ending-screen')).toBeVisible();
  await expect(startup(page)).toBeHidden();
});

test('hands off to saving-disabled fallback and reopens the same paused save after a read failure', async ({ page }) => {
  const { raw, game } = await seedPaused(page, 'corporate-insolvent', true);
  await page.goto('./');
  await expect(page.getByTestId('save-notice')).toHaveText(/Autosave is disabled/);
  await expect(startup(page)).toBeHidden();
  await page.getByTestId('manual-cycle').click();
  await expect(page.getByTestId('manual-feedback')).toContainText('1');
  await page.evaluate(() => { sessionStorage.setItem('startup-read-recovered', 'yes'); });
  expect(await page.evaluate((saveKey) => localStorage.getItem(saveKey), key)).toBe(raw);
  await page.reload();
  await expect(page.getByTestId('run-paused')).toBeVisible();
  await expect(page.getByTestId('insolvency-warning')).toBeVisible();
  await openSave(page);
  await page.getByTestId('save-export').click();
  const reopened = importSave(await page.getByTestId('save-code').inputValue(), CONTENT);
  expect(reopened.currentPhase).toBe(game.currentPhase);
  expect(reopened.simTimeSec).toBe(game.simTimeSec);
  expect(reopened.unlockedNodes).toEqual(game.unlockedNodes);
});

test('retains the corrupt source if a backup write fails', async ({ page }) => {
  const raw = '{"deliberately damaged"';
  await page.addInitScript(({ key: saveKey, raw: save }) => {
    if (!localStorage.getItem(saveKey)) localStorage.setItem(saveKey, save);
    const write = Reflect.get<typeof Storage.prototype, 'setItem'>(Storage.prototype, 'setItem');
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === 'daemon-zero.save.corrupt-backup') throw new Error('Injected backup write failure');
      write.call(this, name, value);
    };
  }, { key, raw });
  await page.goto('./');
  await expect(page.getByTestId('save-notice')).toHaveText(/Autosave is disabled/);
  await expect(startup(page)).toBeHidden();
  expect(await page.evaluate((saveKey) => localStorage.getItem(saveKey), key)).toBe(raw);
});

test.describe('when JavaScript is disabled', () => {
  test.use({ javaScriptEnabled: false });
  test('explains why the game cannot start', async ({ page }) => {
    await page.goto('./');
    await expect(startup(page).getByText(/needs JavaScript/)).toBeVisible();
  });
});
