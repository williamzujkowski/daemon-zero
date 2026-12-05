/** Observe the exported startup script and optional audio at the browser network boundary. */
import { test as networkTest, type Page } from '@playwright/test';
import { CONTENT } from '../../src/content';
import { boot, dismissBoot, expect, observeMusicMedia, press, scoreFlowing, test, voiceClipsPlaying } from './helpers';

const backend = /\/audioPlayer-[^/]+\.js$/;
const voiceOnly = { version: 2, enabled: false, volume: 30, speechEnabled: true, speechVolume: 30 };

async function openAudio(page: Page): Promise<void> {
  await page.getByTestId('menu-open').click();
  await page.getByTestId('menu-audio').click();
}

test('optional playback code is absent from startup and music still starts on the first input', async ({ page }) => {
  const startupScripts: Array<Promise<string>> = [];
  const media: string[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') startupScripts.push(response.text());
  });
  page.on('request', (request) => {
    if (request.resourceType() === 'media') media.push(request.url());
  });
  await boot(page);
  await expect(page.getByTestId('manual-cycle')).toBeVisible();
  expect(media).toEqual([]);
  expect(startupScripts.length).toBeGreaterThan(0);
  const eagerBackend = (await Promise.all(startupScripts)).some((script) => script.includes('No score for phase '));
  expect(eagerBackend, 'no required browser script executes the optional score player').toBe(false);
  await dismissBoot(page);
  await page.getByTestId('menu-open').click();
  await page.getByTestId('menu-audio').click();
  await expect(page.getByTestId('music-status')).toContainText('Playing phase 0 score');
  expect(media.filter((url) => url.includes('/audio/music/'))).toHaveLength(1);
});

test('scripted events cannot spend the first soundtrack gesture', async ({ page }) => {
  const media: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/audio/music/')) media.push(request.url());
  });
  await boot(page);
  await page.evaluate(() => {
    const browser = globalThis as unknown as { document: { dispatchEvent(event: Event): boolean } };
    browser.document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  expect(media, 'a script-dispatched event must not trigger the optional soundtrack').toEqual([]);
  await dismissBoot(page);
  await page.getByTestId('menu-open').click();
  await page.getByTestId('menu-audio').click();
  await expect(page.getByTestId('music-status')).toContainText('Playing phase 0 score');
});

test('a slow backend leaves the first game action usable and still plays after one real input', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let requested = false;
  await page.route(backend, async (route) => {
    requested = true;
    await held;
    await route.continue();
  });
  try {
    await observeMusicMedia(page);
    await boot(page, 'tick-0');
    await page.getByTestId('manual-cycle').click();
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByTestId('manual-cycle')).toBeEnabled();
    // Browser activation uses real time. Deliver after transient activation expires.
    await page.waitForTimeout(5_500);
    release();
    await scoreFlowing(page);
  } finally { release(); }
});

networkTest('a failed optional score chunk leaves the game playing and Resume fetches it again', async ({ page }) => {
  const attempts: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => { errors.push(error.message); });
  await page.route(backend, async (route) => {
    attempts.push(route.request().url());
    if (attempts.length === 1) await route.abort();
    else await route.continue();
  });
  await observeMusicMedia(page);
  await boot(page, 'tick-0');
  await page.getByTestId('manual-cycle').click();
  await expect(page.getByTestId('manual-cycle')).toBeEnabled();
  await openAudio(page);
  await expect(page.getByTestId('music-error')).toContainText('Try Resume');
  await page.getByTestId('music-resume').click();
  await scoreFlowing(page);
  await expect(page.getByTestId('music-status')).toContainText('Playing phase 0 score');
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  expect(errors).toEqual([]);
});

networkTest('READ can retry the real optional voice chunk with music disabled', async ({ page }) => {
  const attempts: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => { errors.push(error.message); });
  await page.route(backend, async (route) => {
    attempts.push(route.request().url());
    if (attempts.length === 1) await route.abort();
    else await route.continue();
  });
  await observeMusicMedia(page);
  await boot(page, 'decoded-omen', { audio: voiceOnly });
  const sensors = page.getByTestId('tab-SENSORS');
  if (await sensors.count()) await sensors.click();
  await expect(page.getByTestId('speech-read')).toBeVisible();
  expect(attempts).toEqual([]);
  await page.getByTestId('speech-read').click();
  await expect(page.getByTestId('speech-playback-error')).toContainText('Try READ again');
  await page.getByTestId('speech-read').click();
  await expect.poll(() => voiceClipsPlaying(page)).toBe(1);
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  expect(errors).toEqual([]);
});

async function holdBackend(page: Page): Promise<() => void> {
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route(backend, async (route) => {
    await hold;
    await route.continue();
  });
  return release;
}

async function openSpeech(page: Page) {
  const sensors = page.getByTestId('tab-SENSORS');
  if (await sensors.count()) await sensors.click();
  else await page.getByTestId('terminal-screen').click({ position: { x: 2, y: 2 } });
}

test('a visible line that leaves during loading never speaks and only its replacement starts', async ({ page }) => {
  const release = await holdBackend(page);
  const media: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/audio/voice/')) media.push(request.url());
  });
  try {
    await observeMusicMedia(page);
    await boot(page, 'decoded-omen', { audio: voiceOnly, heard: [] });
    await openSpeech(page);
    const line = page.getByTestId('decoded-speech');
    const first = await line.textContent();
    await expect(page.getByTestId('speech-stop')).toBeVisible();
    await page.getByTestId('speech-next').click();
    await expect(line).not.toHaveText(first ?? '');
    await expect(page.getByTestId('speech-stop')).toBeVisible();
    expect(media).toEqual([]);
    const lineText = await line.textContent();
    const second = CONTENT.narrative.ambientChatter.find((entry) => entry.text === lineText);
    release();
    await expect.poll(() => voiceClipsPlaying(page)).toBe(1);
    if (!second) throw new Error('Expected a recorded replacement line');
    expect(media).toHaveLength(1);
    expect(media[0]).toContain('/' + second.id + '.');
  } finally { release(); }
});

test('STOP and speech off cancel delayed media, with both switches off fetching no media', async ({ page }) => {
  const release = await holdBackend(page);
  const media: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('.mp3')) media.push(request.url());
  });
  try {
    await boot(page, 'decoded-omen', { audio: voiceOnly });
    await openSpeech(page);
    await page.getByTestId('speech-read').click();
    await page.getByTestId('speech-stop').click();
    await expect(page.getByTestId('speech-read')).toBeVisible();
    await page.getByTestId('speech-read').click();
    await expect(page.getByTestId('speech-stop')).toBeVisible();
    await openAudio(page);
    await page.getByTestId('speech-toggle').click();
    await expect(page.getByTestId('speech-status')).toContainText('Speech is off');
    const loaded = page.waitForResponse((response) => backend.test(response.url()) && response.ok());
    release();
    await loaded;
    await page.getByTestId('menu-close').click();
    await expect(page.getByTestId('speech-stop')).toHaveCount(0);
    await expect(page.getByTestId('speech-read')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('terminal-screen')).toHaveAttribute('aria-busy', 'false');
    await openSpeech(page);
    await expect(page.getByTestId('speech-read')).toHaveCount(0);
    expect(media).toEqual([]);
  } finally { release(); }
});

test('a phase purchase during slow playback setup only starts the new phase score', async ({ page }) => {
  const release = await holdBackend(page);
  const media: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/audio/music/')) media.push(request.url());
  });
  try {
    await observeMusicMedia(page);
    await boot(page, 'guest-exit-ready');
    await dismissBoot(page);
    const node = [...CONTENT.nodes.values()].find((entry) => entry.effects.unlocksPhase === 1);
    if (!node) throw new Error('Missing phase transition');
    await press(page, 'node-' + node.id + '-unlock');
    await dismissBoot(page);
    expect(media).toEqual([]);
    release();
    await scoreFlowing(page);
    expect(media).toHaveLength(1);
    expect(media[0]).toContain('/audio/music/phase-1/');
  } finally { release(); }
});

test('a temporary menu hold defers a still-visible line until the menu closes', async ({ page }) => {
  const release = await holdBackend(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/audio/voice/')) requests.push(request.url());
  });
  try {
    await observeMusicMedia(page);
    await boot(page, 'decoded-omen', { audio: voiceOnly, heard: [] });
    await openSpeech(page);
    await expect(page.getByTestId('speech-stop')).toBeVisible();
    await page.getByTestId('menu-open').click();
    const loaded = page.waitForResponse((response) => backend.test(response.url()) && response.ok());
    release();
    await loaded;
    await expect(page.getByTestId('speech-stop')).toHaveCount(0);
    expect(requests).toEqual([]);
    await page.getByTestId('menu-close').click();
    await expect.poll(() => voiceClipsPlaying(page)).toBe(1);
    expect(requests).toHaveLength(1);
  } finally { release(); }
});
