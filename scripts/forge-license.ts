/** Verify the exact Forge artifact and the dependency review rows covered by its BSD grant. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { z } from 'zod';

const FORGE_NAME = 'node-forge';
const FORGE_SPDX = '(BSD-3-Clause OR GPL-2.0)';
const BASELINE = '1.4.4';
const FIXED = '1.5.0';
export const FORGE_ALLOWANCE = 'pkg:npm/node-forge';
export const FORGE_TARBALL = 'https://registry.npmjs.org/node-forge/-/node-forge-1.5.0.tgz';
export const MAX_FORGE_ARCHIVE_BYTES = 1024 * 1024;
const LICENSE_SHA256 = 'f63ff0e4e239244aa79280da2dd4811a0469e5e201caf5cbc0d97c3a1dff8e82';
const INTEGRITY = {
  [BASELINE]: 'sha512-T6VRRpF3+czIGcXW/LOeoD7Ej28d8CF1UMEAbJyJRUtYMvyXAgxUPW2kbUibumvV9LiUQAznJOFyeYclzSJMMg==',
  [FIXED]: 'sha512-tgu4P1sZf7VLoFb6MYApMTG1R2wEItBN7GFtY180fgwO7ePGH7yIzRK97YsRiRJJZZTwEFOHnz+naCvz8DJgMQ==',
};
type ForgeVersion = keyof typeof INTEGRITY;

const record = z.record(z.string(), z.unknown());
const yaml: unknown = createRequire(import.meta.url)('js-yaml');
const { loadAll } = z.object({
  loadAll: z.custom<(text: string) => unknown[]>((value) => typeof value === 'function'),
}).parse(yaml);

const FORGE_MENTION = /(?<![\w@/-])node-forge(?![\w-])/i;

function checkLockReference(key: string, value: unknown, path: readonly string[], version: ForgeVersion): number {
  const group = path.at(-1);
  if (path.length === 1 && (group === 'packages' || group === 'snapshots') && key === `${FORGE_NAME}@${version}`) return 0;
  if (path.length === 1 && group === 'overrides' && key === 'node-forge@>=1 <1.5.0' && value === version && version === FIXED) return 0;
  // A PR base lock from before this migration still carries the previous exact override.
  if (path.length === 1 && group === 'overrides' && key === 'node-forge@>=1 <1.4.4' && value === BASELINE && version === BASELINE) return 0;
  if ((group === 'dependencies' || group === 'optionalDependencies') && key === FORGE_NAME && value === version) return 1;
  throw new Error(`Unexpected Forge lock reference at ${[...path, key].join('/')}`);
}

function inspectLockReferences(root: unknown, version: ForgeVersion, allowForge: boolean): number {
  const seen = new WeakSet();
  function visit(value: unknown, path: readonly string[]): number {
    if (typeof value === 'string') {
      if (FORGE_MENTION.test(value)) throw new Error(`Unexpected Forge lock value at ${path.join('/')}`);
      return 0;
    }
    if (typeof value !== 'object' || value === null) return 0;
    if (seen.has(value) || path.length > 30) throw new Error('Aliased or excessively nested pnpm lock data');
    seen.add(value);
    let references = 0;
    for (const [key, child] of Object.entries(value)) {
      if (FORGE_MENTION.test(key)) {
        if (!allowForge) throw new Error('Forge appeared in the pnpm bootstrap lock document');
        references += checkLockReference(key, child, path, version);
      }
      references += visit(child, [...path, key]);
    }
    return references;
  }
  return visit(root, []);
}

export function assertForgeLock(text: string, allowBaseline = false): ForgeVersion {
  if (Buffer.byteLength(text) > 2 * MAX_FORGE_ARCHIVE_BYTES) throw new Error('PNPM lock exceeds the Forge proof size bound');
  const documents = loadAll(text);
  if (documents.length !== 2) throw new Error('Expected the pnpm bootstrap and project lock documents');
  const lock = record.parse(documents[1]);
  if (lock.lockfileVersion !== '9.0') throw new Error('Unexpected pnpm project lock format');
  const packages = record.parse(lock.packages);
  const snapshots = record.parse(lock.snapshots);
  const fixedKey = `${FORGE_NAME}@${FIXED}`;
  const baselineKey = `${FORGE_NAME}@${BASELINE}`;
  const version = allowBaseline && !Object.hasOwn(packages, fixedKey) && Object.hasOwn(packages, baselineKey) ? BASELINE : FIXED;
  const packageKey = `${FORGE_NAME}@${version}`;
  const metadata = record.parse(packages[packageKey]);
  z.strictObject({ integrity: z.literal(INTEGRITY[version]) }).parse(metadata.resolution);
  if (!Object.hasOwn(snapshots, packageKey)) throw new Error('Forge lock is missing the reviewed snapshot');
  inspectLockReferences(documents[0], version, false);
  if (inspectLockReferences(lock, version, true) < 1) throw new Error('Forge has no resolved dependency references');
  return version;
}

/**
 * Match the full name the pinned Dependency Review action uses for exemptions.
 * Namespace-only PURLs, case folding and percentage escapes affect the match.
 */
function actionMatchesForge(purl: string): boolean {
  if (purl === '') return false;
  const [prefix, first, ...remaining] = purl.split('/');
  if (!prefix || !/^pkg:[a-z0-9_-]+$/i.test(prefix) || !prefix.startsWith('pkg:') || !first) {
    throw new Error('Malformed PURL in Dependency Review output');
  }
  const namespace = remaining.length > 0 ? decodeURIComponent(first) : '';
  const namePart = remaining.length > 0 ? remaining.join('/') : first;
  const rawName = namePart.match(/^([^@#?]+)/)?.[1] ?? '';
  const name = decodeURIComponent(rawName);
  const fullName = namespace && name ? `${namespace}/${name}` : name || namespace;
  if (fullName === '') throw new Error('Missing package name in Dependency Review PURL');
  return prefix.toLowerCase() === 'pkg:npm' && fullName.toLowerCase() === FORGE_NAME;
}

const graphRow = z.object({
  change_type: z.enum(['added', 'removed']),
  ecosystem: z.string(),
  name: z.string(),
  version: z.string(),
  package_url: z.string(),
  manifest: z.string(),
  license: z.string().nullable(),
});

export function assertForgeGraph(raw: string, baseVersion: string): void {
  const rows = z.array(graphRow).parse(JSON.parse(raw));
  const forge = rows.filter((row) => {
    const matchesPurl = actionMatchesForge(row.package_url);
    return matchesPurl || row.name.toLowerCase() === FORGE_NAME;
  });
  if (baseVersion === FIXED && forge.length === 0) return;
  if (baseVersion !== BASELINE || forge.length !== 2) throw new Error('Unexpected Forge dependency-graph changes');

  for (const [type, version, purl] of [
    ['removed', BASELINE, FORGE_ALLOWANCE],
    ['added', FIXED, `${FORGE_ALLOWANCE}@${FIXED}`],
  ]) {
    const matching = forge.filter((row) => row.change_type === type
      && row.version === version && row.package_url === purl && row.ecosystem === 'npm'
      && row.name === FORGE_NAME && row.manifest === 'pnpm-lock.yaml' && row.license === FORGE_SPDX);
    if (matching.length !== 1) throw new Error(`Missing canonical Forge ${String(type)} row for ${String(version)}`);
  }
}

/** Bind the exact GitHub event refs to the checkout before either license proof. */
export function assertForgeCheckout(mergeSha: string, parents?: readonly [string, string], cwd?: string): void {
  const git = (args: readonly string[]): string => {
    const result = spawnSync('git', args, { encoding: 'utf8', cwd });
    if (result.error || result.status !== 0) throw new Error('Cannot read Git checkout for the Forge proof');
    return result.stdout.trim();
  };
  const actual = git(['rev-parse', 'HEAD']);
  if (!/^[a-f0-9]{40}$/.test(mergeSha) || actual !== mergeSha) {
    throw new Error('Forge proof checkout HEAD differs from the event commit');
  }
  if (parents && git(['show', '-s', '--format=%P', actual]) !== parents.join(' ')) {
    throw new Error('Forge proof merge parents differ from the raw pull request refs');
  }
}

function readTar(archive: Buffer, args: readonly string[]): Buffer {
  const result = spawnSync('tar', args, { input: archive, maxBuffer: MAX_FORGE_ARCHIVE_BYTES });
  if (result.error || result.status !== 0) throw new Error('Failed to read verified Forge tarball');
  return result.stdout;
}

export function assertForgeContents(manifest: Buffer, license: Buffer): void {
  const schema = z.object({ name: z.literal(FORGE_NAME), version: z.literal(FIXED), license: z.literal(FORGE_SPDX) });
  schema.parse(JSON.parse(manifest.toString('utf8')));
  if (createHash('sha256').update(license).digest('hex') !== LICENSE_SHA256) {
    throw new Error('Forge LICENSE does not match the selected BSD-3-Clause grant');
  }
}

export function assertForgeArchive(archive: Buffer): void {
  if (archive.length === 0 || archive.length > MAX_FORGE_ARCHIVE_BYTES) throw new Error('Invalid Forge tarball size');
  const digest = createHash('sha512').update(archive).digest('base64');
  if (`sha512-${digest}` !== INTEGRITY[FIXED]) throw new Error('Forge tarball integrity does not match the lock');
  const manifest = 'package/package.json';
  const license = 'package/LICENSE';
  const members = readTar(archive, ['-tzf', '-']).toString('utf8').split('\n');
  for (const member of [manifest, license]) {
    if (members.filter((entry) => entry === member).length !== 1) throw new Error(`Missing or duplicate Forge archive member ${member}`);
  }
  assertForgeContents(readTar(archive, ['-xOzf', '-', manifest]), readTar(archive, ['-xOzf', '-', license]));
}
