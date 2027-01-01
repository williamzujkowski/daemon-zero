/** Tests for the exact Forge registry attestation and its mandatory CI wiring. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertForgeArchive, assertForgeCheckout, assertForgeContents, assertForgeGraph, assertForgeLock } from '../scripts/forge-license';

const SPDX = '(BSD-3-Clause OR GPL-2.0)';
const FIXED_INTEGRITY = 'sha512-tgu4P1sZf7VLoFb6MYApMTG1R2wEItBN7GFtY180fgwO7ePGH7yIzRK97YsRiRJJZZTwEFOHnz+naCvz8DJgMQ==';
const OLD_INTEGRITY = 'sha512-T6VRRpF3+czIGcXW/LOeoD7Ej28d8CF1UMEAbJyJRUtYMvyXAgxUPW2kbUibumvV9LiUQAznJOFyeYclzSJMMg==';

function lock(version = '1.5.0', integrity = FIXED_INTEGRITY): string {
  return `lockfileVersion: '9.0'
---
lockfileVersion: '9.0'
packages:
  node-forge@${version}:
    resolution: {integrity: ${integrity}}
snapshots:
  expo-cli@1:
    dependencies:
      node-forge: ${version}
  node-forge@${version}: {}
`;
}

/** Add one entry to the project lock's top-level overrides, as pnpm writes them. */
function withOverride(text: string, key: string, value: string): string {
  const result = text.replace('---\nlockfileVersion: \'9.0\'\n', `---\nlockfileVersion: '9.0'\noverrides:\n  ${key}: ${value}\n`);
  if (result === text) throw new Error('Override fixture did not apply');
  return result;
}

const forgeRow = {
  ecosystem: 'npm',
  manifest: 'pnpm-lock.yaml',
  name: 'node-forge',
  license: SPDX,
};
const removed = { ...forgeRow, change_type: 'removed', version: '1.4.4', package_url: 'pkg:npm/node-forge' };
const added = { ...forgeRow, change_type: 'added', version: '1.5.0', package_url: 'pkg:npm/node-forge@1.5.0' };

describe('Forge pnpm lock and registry artifact', () => {
  it('accepts the installed project lock and only admits the old version as a PR baseline', () => {
    expect(assertForgeLock(readFileSync('pnpm-lock.yaml', 'utf8'))).toBe('1.5.0');
    expect(assertForgeLock(lock('1.4.4', OLD_INTEGRITY), true)).toBe('1.4.4');
    expect(() => assertForgeLock(lock('1.4.4', OLD_INTEGRITY))).toThrow();
  });

  it.each([
    ['wrong integrity', lock('1.5.0', 'sha512-unexpected')],
    ['future package', lock('1.5.1')],
    ['missing package', lock().replaceAll('node-forge', 'another')],
    ['missing lock document', lock().split('---\n')[1] ?? ''],
    ['extra package', lock().replace('packages:\n', 'packages:\n  node-forge@2.0.0: {}\n')],
    ['duplicate package key', lock().replace('packages:\n', 'packages:\n  node-forge@1.5.0: {}\n')],
    ['different optional version', lock().replace('    dependencies:', '    optionalDependencies:\n      node-forge: 9.0.0\n    dependencies:')],
    ['an alias', lock().replace('      node-forge: 1.5.0', '      alias: node-forge@1.5.0')],
    ['registry URL replacement', lock().replace('resolution: {', 'resolution: {tarball: https://example.org/forge.tgz, ')],
    ['bootstrap reference', 'node-forge: 1.5.0\n' + lock()],
    ['missing reachable dependency', lock().replace('    dependencies:\n      node-forge: 1.5.0', '    dependencies: {}')],
  ])('rejects %s', (_description, value) => {
    expect(() => assertForgeLock(value)).toThrow();
  });

  describe('override entries', () => {
    const OLD_KEY = 'node-forge@>=1 <1.4.4';
    const FIXED_KEY = 'node-forge@>=1 <1.5.0';
    const base = (key: string, value: string): string => withOverride(lock('1.4.4', OLD_INTEGRITY), key, value);
    const fixed = (key: string, value: string): string => withOverride(lock(), key, value);

    it('accepts the previous override only for the baseline in base mode, and the fixed override for 1.5.0', () => {
      expect(assertForgeLock(base(OLD_KEY, '1.4.4'), true)).toBe('1.4.4');
      expect(() => assertForgeLock(base(OLD_KEY, '1.4.4'))).toThrow();
      expect(assertForgeLock(fixed(FIXED_KEY, '1.5.0'))).toBe('1.5.0');
      expect(assertForgeLock(fixed(FIXED_KEY, '1.5.0'), true)).toBe('1.5.0');
    });

    it.each([
      ['previous override on the fixed lock', fixed(OLD_KEY, '1.4.4'), false],
      ['previous override on the fixed lock in base mode', fixed(OLD_KEY, '1.4.4'), true],
      ['previous key with the fixed value', fixed(OLD_KEY, '1.5.0'), false],
      ['previous key with the fixed value in base mode', base(OLD_KEY, '1.5.0'), true],
      ['previous key with an older value', base(OLD_KEY, '1.4.3'), true],
      ['previous key with a newer value', base(OLD_KEY, '1.4.5'), true],
      ['previous key with a range value', base(OLD_KEY, '^1.4.4'), true],
      ['another range key for the baseline', base('node-forge@<1.4.4', '1.4.4'), true],
      ['a respaced previous key', base('node-forge@>=1  <1.4.4', '1.4.4'), true],
      ['a bare override key for the baseline', base('node-forge', '1.4.4'), true],
      ['the fixed key for the baseline', base(FIXED_KEY, '1.4.4'), true],
      ['the fixed key with a newer value', fixed(FIXED_KEY, '1.5.1'), false],
      ['the fixed key with the baseline value', fixed(FIXED_KEY, '1.4.4'), false],
      ['the fixed key with a range value in base mode', fixed(FIXED_KEY, '^1.5.0'), true],
    ])('rejects %s', (_description, value, allowBaseline) => {
      expect(() => assertForgeLock(value, allowBaseline)).toThrow(/Unexpected Forge lock reference at overrides/);
    });
  });

  it('verifies integrity before passing any archive bytes to tar', () => {
    expect(() => { assertForgeArchive(Buffer.from('invalid gzip')); }).toThrow(/integrity/);
    expect(() => { assertForgeArchive(Buffer.alloc(0)); }).toThrow(/size/);
  });

  it('requires exact manifest identity and LICENSE bytes', () => {
    const manifest = { name: 'node-forge', version: '1.5.0', license: SPDX };
    expect(() => { assertForgeContents(Buffer.from(JSON.stringify(manifest)), Buffer.from('Changed LICENSE')); }).toThrow(/LICENSE/);
    for (const change of [{ name: 'other' }, { version: '1.5.1' }, { license: 'GPL-2.0' }]) {
      expect(() => { assertForgeContents(Buffer.from(JSON.stringify({ ...manifest, ...change })), Buffer.alloc(0)); }).toThrow();
    }
  });
});

describe('exact graph output for the approved allowance', () => {
  it('accepts only the canonical replacement pair during migration and no Forge delta afterwards', () => {
    expect(() => { assertForgeGraph(JSON.stringify([removed, added]), '1.4.4'); }).not.toThrow();
    expect(() => { assertForgeGraph('[]', '1.5.0'); }).not.toThrow();
    expect(() => { assertForgeGraph(JSON.stringify([{ ...added, name: '@scope/other', package_url: 'pkg:npm/%40scope%2Fother' }]), '1.5.0'); }).not.toThrow();
  });

  it.each([
    ['missing rows', []],
    ['removed without replacement', [removed]],
    ['extra version', [removed, added, { ...added, version: '1.5.1' }]],
    ['duplicate row', [removed, added, added]],
    ['another manifest', [removed, { ...added, manifest: 'package.json' }]],
    ['other license', [removed, { ...added, license: 'GPL-2.0-only' }]],
    ['missing Forge PURL', [removed, { ...added, package_url: '' }]],
    ['wrong ecosystem', [removed, { ...added, ecosystem: 'pypi' }]],
  ])('rejects %s', (_description, rows) => {
    expect(() => { assertForgeGraph(JSON.stringify(rows), '1.4.4'); }).toThrow();
  });

  it.each([
    'pkg:npm/node-forge/',
    'pkg:NPM/Node-Forge',
    'pkg:npm/%6eode-forge@9.0.0',
    'pkg:npm/node-forge/@2.0.0',
    'pkg:npm/nod%65-forge/?qualifier=unknown',
    'pkg:npm/%zz',
  ])('fails on noncanonical excluded PURL %s', (packageUrl) => {
    const hidden = { ...added, name: 'unrelated', package_url: packageUrl };
    expect(() => { assertForgeGraph(JSON.stringify([hidden]), '1.5.0'); }).toThrow();
  });

  it('fails on missing and malformed action output and unknown baseline', () => {
    for (const raw of ['', 'null', '{', JSON.stringify([{}])]) {
      expect(() => { assertForgeGraph(raw, '1.5.0'); }).toThrow();
    }
    expect(() => { assertForgeGraph('[]', '9.0.0'); }).toThrow();
    expect(() => { assertForgeGraph(JSON.stringify([removed, added]), '1.5.0'); }).toThrow();
  });
});

it('rejects wrong valid commits with the same Forge lock as the event merge and raw refs', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'forge-ref-test-'));
  const git = (...args: string[]): string => {
    const result = spawnSync('git', ['-c', 'user.name=Forge test', '-c', 'user.email=forge@example.test', ...args], {
      cwd,
      encoding: 'utf8',
    });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  };
  try {
    git('init', '-q');
    // The test writes within its own mkdtemp-created repository.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    writeFileSync(join(cwd, 'pnpm-lock.yaml'), lock());
    git('add', 'pnpm-lock.yaml');
    const tree = git('write-tree');
    const base = git('commit-tree', tree, '-m', 'base');
    const head = git('commit-tree', tree, '-p', base, '-m', 'PR head');
    const wrong = git('commit-tree', tree, '-p', base, '-m', 'unrelated same-lock commit');
    const merge = git('commit-tree', tree, '-p', base, '-p', head, '-m', 'PR event merge');
    git('checkout', '-q', '--detach', merge);
    expect(assertForgeLock(git('show', `${wrong}:pnpm-lock.yaml`))).toBe('1.5.0');
    expect(() => { assertForgeCheckout(merge, [base, head], cwd); }).not.toThrow();
    expect(() => { assertForgeCheckout(merge, [base, wrong], cwd); }).toThrow(/merge parents/);
    expect(() => { assertForgeCheckout(merge, [wrong, head], cwd); }).toThrow(/merge parents/);
    git('checkout', '-q', '--detach', wrong);
    expect(() => { assertForgeCheckout(merge, [base, head], cwd); }).toThrow(/checkout HEAD/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it('keeps the two independent proofs in protected verify and preserves license and security gates', () => {
  const workflow = readFileSync('.github/workflows/dependency-review.yml', 'utf8');
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  expect(workflow).toMatch(/^on:\n {2}workflow_call:\s*$/m);
  expect(workflow).not.toMatch(/^concurrency:/m);
  expect(workflow).not.toContain('continue-on-error:');
  expect(workflow).toMatch(/allow-dependencies-licenses: .*steps\.forge\.outputs\.allowance/);
  expect(workflow).toMatch(/FORGE_GRAPH: .*steps\.review\.outputs\['dependency-changes'\]/);
  expect(workflow).toMatch(/fail-on-severity: moderate/);
  expect(workflow).toMatch(/fail-on-scopes: runtime, development/);
  expect(workflow).toMatch(/deny-licenses: GPL-2\.0-only, .+AGPL-3\.0-only/);
  expect(ci).toMatch(/needs: \[checks, unit, unit-coverage, e2e, pages, dependency-review, android-release-emulator\]/);
  expect(ci).toContain('if [[ "$DEPENDENCY_REVIEW" != success ]]; then');
  expect(ci).toContain('if [[ "$ANDROID_RELEASE" != success ]]; then');
  expect(ci).toContain('run: make security');
  expect(ci).toContain('run: make sbom');
});
