/**
 * Exports the actual production web and native JavaScript and inspects every emitted JavaScript chunk.
 * A stale dist folder cannot make a development-hook leak pass this gate, and since the release (#233)
 * every platform must carry the Earned Access route (T5, #205), and no platform may carry package.json (#784, #787).
 */
import { openAsBlob } from 'node:fs';
import { mkdtemp, opendir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { packIds } from '../src/content/pack';
import { EARNED_ACCESS_PACK } from '../src/content';
import { assertFinished, runCommand } from './export-process';
import { manifestStringsIn } from './manifest-strings';

// The expo CLI itself, not the pnpm wrapper, so the limit reaches the process that bundles (#660).
const EXPO_CLI = createRequire(__filename).resolve('expo/bin/cli');
/**
 * Guards a hung export; it is not a speed budget (#660, docs/TESTING.md "The production export's limit"). CI exports
 * all three platforms on a cold Metro cache: 46.8-88.3 s (median 62.7 s) over 26 hosted runs, three cut at 90 s.
 */
const EXPORT_LIMIT_MS = 240_000;

const outputs: string[] = [];
const chunks: string[] = [];
const byPlatform = new Map<string, string[]>();

async function exportBuild(args: string[]) {
  const output = await mkdtemp(join(tmpdir(), 'daemon-zero-export-'));
  outputs.push(output);
  const env: NodeJS.ProcessEnv = { ...process.env, EXPO_NO_TELEMETRY: '1', CI: '1' };
  delete env.NO_COLOR;
  const run = await runCommand(process.execPath, [EXPO_CLI, 'export', ...args, '--output-dir', output], { env, timeoutMs: EXPORT_LIMIT_MS });
  return { output, run };
}

async function readChunks(output: string): Promise<string[]> {
  const read: string[] = [];
  for await (const entry of await opendir(output, { recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const text = await (await openAsBlob(join(entry.parentPath, entry.name))).text();
    read.push(text);
    for (const platform of ['web', 'android', 'ios']) {
      if (entry.parentPath.split(/[\\/]/).includes(platform)) byPlatform.set(platform, [...(byPlatform.get(platform) ?? []), text]);
    }
  }
  return read;
}

beforeAll(async () => {
  const { output, run } = await exportBuild(['--platform', 'all', '--no-bytecode']);
  // A timeout or crash fails here as itself; before #660 a killed export could exit 0 and surface as "no chunks".
  assertFinished(run, 'expo export --platform all', EXPORT_LIMIT_MS);
  expect(run.status, run.log).toBe(0);
  chunks.push(...await readChunks(output));
  expect(chunks.length).toBeGreaterThan(0);
  expect([...byPlatform.keys()].sort()).toEqual(['android', 'ios', 'web']);
}, EXPORT_LIMIT_MS + 30_000);

afterAll(async () => { for (const output of outputs) await rm(output, { recursive: true, force: true }); });

it('never ships window.__daemon in the production web/native exports', () => {
  for (const chunk of chunks) expect(chunk).not.toContain('__daemon');
});

it('never ships the development drawer or its mutation controls in production', () => {
  for (const chunk of chunks) for (const marker of ['dev-drawer', 'dev-open', 'dev-grant', 'dev-force-wipe']) {
    expect(chunk).not.toContain(marker);
  }
});

// The fold (#233): every production export carries the Earned Access route, and nothing names the
// retired preview overlay. The positive check is per platform, so a platform built without the pack fails.
it('ships the Earned Access route in every production web/native export, and no preview overlay sentinel', () => {
  const ids = packIds(EARNED_ACCESS_PACK);
  expect(ids.length).toBeGreaterThan(40);
  for (const platform of ['web', 'android', 'ios']) {
    const text = (byPlatform.get(platform) ?? []).join('\n');
    expect(ids.filter((id) => !text.includes(id)), platform).toEqual([]);
  }
  for (const chunk of chunks) expect(chunk).not.toContain('daemon-zero:preview-overlay');
});

// The backstop behind tests/no-package-json-in-app.spec.ts (#787): however package.json reached the bundle, Metro
// ships it whole, so its scripts, dependency pins and packageManager pin would show up here on every platform.
it('never ships package.json in the production web/native exports', () => {
  const found = ['web', 'android', 'ios'].map((platform) =>
    [platform, new Set((byPlatform.get(platform) ?? []).flatMap((chunk) => manifestStringsIn(chunk))).size]);
  expect(Object.fromEntries(found)).toEqual({ web: 0, android: 0, ios: 0 });
});
