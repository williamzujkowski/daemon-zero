/**
 * Exports the actual production web and native JavaScript, inspects every emitted JavaScript chunk for the development
 * and Earned Access markers, and checks every emitted file, text or binary, for package.json.
 * A stale dist folder cannot make a development-hook leak pass this gate, and since the release (#233)
 * every platform must carry the Earned Access route (T5, #205), and no emitted file may carry package.json
 * (#784, #787, #806).
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { packIds } from '../src/content/pack';
import { EARNED_ACCESS_PACK } from '../src/content';
import { assertFinished, runCommand } from './export-process';
import { EXPORT_PLATFORMS, type ExportFile, manifestLeaks, readExport } from './export-files';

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
const textFiles: ExportFile[] = [];
const binaryFiles: ExportFile[] = [];

async function exportBuild(args: string[]) {
  const output = await mkdtemp(join(tmpdir(), 'daemon-zero-export-'));
  outputs.push(output);
  const env: NodeJS.ProcessEnv = { ...process.env, EXPO_NO_TELEMETRY: '1', CI: '1' };
  delete env.NO_COLOR;
  const run = await runCommand(process.execPath, [EXPO_CLI, 'export', ...args, '--output-dir', output], { env, timeoutMs: EXPORT_LIMIT_MS });
  return { output, run };
}

/** The JavaScript chunks, per platform folder, for the marker checks; every file is kept for the manifest check. */
function keepChunks(files: readonly ExportFile[]) {
  for (const file of files) {
    if (!file.path.endsWith('.js')) continue;
    chunks.push(file.text);
    if (file.platform !== undefined) byPlatform.set(file.platform, [...(byPlatform.get(file.platform) ?? []), file.text]);
  }
}

beforeAll(async () => {
  const { output, run } = await exportBuild(['--platform', 'all', '--no-bytecode']);
  // A timeout or crash fails here as itself; before #660 a killed export could exit 0 and surface as "no chunks".
  assertFinished(run, 'expo export --platform all', EXPORT_LIMIT_MS);
  expect(run.status, run.log).toBe(0);
  const { text, binary } = await readExport(output);
  textFiles.push(...text);
  binaryFiles.push(...binary);
  keepChunks(text);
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
  for (const platform of EXPORT_PLATFORMS) {
    const text = (byPlatform.get(platform) ?? []).join('\n');
    expect(ids.filter((id) => !text.includes(id)), platform).toEqual([]);
  }
  for (const chunk of chunks) expect(chunk).not.toContain('daemon-zero:preview-overlay');
});

// The backstop behind tests/no-package-json-in-app.spec.ts (#787): however package.json reached the bundle, Metro
// ships it whole, so its scripts, dependency pins and packageManager pin would show up here on every platform. It reads
// every file of the export, not only chunks: a copy in public/ ships verbatim at the export root (#806). Binary files
// are read as Latin-1 too, so a copy with one stray byte or NUL is not skipped for being "binary".
it('never ships package.json in any file of the production web/native exports', () => {
  const scanned = textFiles.map((file) => file.path);
  expect(scanned).toEqual(expect.arrayContaining(['index.html', 'metadata.json']));
  // Only images, audio and fonts may be binary; a script or document read as binary would be checked only byte for byte.
  expect(binaryFiles.map((file) => file.path).filter((path) => /\.(?:js|json|html?|css|map|txt|webmanifest)$/i.test(path))).toEqual([]);
  expect(manifestLeaks([...textFiles, ...binaryFiles])).toEqual({});
});
