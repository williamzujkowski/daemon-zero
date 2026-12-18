/** The app bundle must not carry package.json (#784): Metro ships an imported JSON file whole,
 *  scripts and toolchain pins included, to show one string. The version comes from a constant
 *  that this spec keeps equal to the manifest.
 *
 *  The import regex is a fast first check, not an exhaustive one. Metro still bundles the manifest
 *  for forms it misses: a comment inside `require(`, `require.context`, a concatenated or const
 *  template-literal specifier, and a re-export through a module under tests/, which is not scanned
 *  (#799 reviews, #801). The real gate is the export backstop in tests/production-export.spec.ts:
 *  it looks for every marker in tests/manifest-strings.ts in the web, Android and iOS exports, and a
 *  planted `require.context` leak showed every marker on each platform in the #799 review (all 51 the
 *  list held then; it has grown since, and tests/manifest-strings.spec.ts pins the current count). */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { APP_VERSION } from '../src/ui/appVersion';

const ROOT = join(__dirname, '..');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
// A module specifier naming package.json, in an import, export-from, require or dynamic import: quoted or a template
// literal, with or without the extension Metro resolves (`'../../package'`), in any letter case (#787).
const MANIFEST_IMPORT =
  /(?:\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(\s*|\bimport\s+)(['"`])[^'"`]*(?<=['"`/])package(?:\.json)?\1/i;
// Root-level source files Metro never bundles: Expo reads app.config.ts at build time, the others are tool configs.
const BUILD_TOOLING = ['app.config.ts', 'eslint.config.mjs', 'vitest.config.mts'];

function sources(dir: string): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- walks the repository's own src tree
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

/** Every module the app can bundle: the src tree and the root entry files. */
function bundledFiles(): string[] {
  return [...sources(join(ROOT, 'src')), join(ROOT, 'App.tsx'), join(ROOT, 'index.ts')];
}

describe('package.json stays out of the app bundle (#784)', () => {
  it('is not imported by any bundled module', () => {
    const files = bundledFiles();
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from the walk above
    const offenders = files.filter((file) => MANIFEST_IMPORT.test(readFileSync(file, 'utf8')))
      .map((file) => relative(ROOT, file));
    expect(offenders).toEqual([]);
  });

  it('recognises the import forms it guards against', () => {
    for (const line of [
      "import { version } from '../../package.json';",
      'import pkg from "../package.json";',
      "export { version } from '../package.json';",
      "const pkg = require('../../package.json');",
      "const pkg = await import('../package.json');",
      "import '../package.json';",
      'const pkg = require(`../../package.json`);',
      'const pkg = await import(`../package.json`);',
      "import { version } from '../../package';",
      "const pkg = require('../package');",
      "import pkg from '../../PACKAGE.JSON';",
      "import pkg from 'package.json';",
    ]) expect(line).toMatch(MANIFEST_IMPORT);
    for (const line of [
      "const label = 'package.json is a tooling file';",
      "import { packIds } from '../content/pack';",
      "import { load } from './packages';",
      "import { thing } from '../package-info';",
      "import x from 'my-package';",
      "import x from 'package.json5';",
    ]) expect(line).not.toMatch(MANIFEST_IMPORT);
  });

  it('scans the entry, the files that show the version and every bundled root file', () => {
    const scanned = bundledFiles().map((file) => relative(ROOT, file));
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from the walk of this repository
    for (const file of scanned) expect(existsSync(join(ROOT, file)), file).toBe(true);
    expect(new Set(scanned).size).toBe(scanned.length);
    for (const file of [pkg.main, 'App.tsx', 'src/ui/appVersion.ts', 'src/ui/UtilityPages.tsx']) {
      expect(scanned, file).toContain(file);
    }
    expect(scanned.filter((file) => file.startsWith('src/')).length).toBeGreaterThan(100);
    // A new root source file must be scanned or named as build tooling, so it cannot import the manifest unseen.
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository root
    const rootSources = readdirSync(ROOT, { withFileTypes: true })
      .filter((entry) => entry.isFile() && SOURCE.test(entry.name)).map((entry) => entry.name).sort();
    expect(rootSources).toEqual([...scanned.filter((file) => !file.includes('/')), ...BUILD_TOOLING].sort());
  });

  it('shows the same version the manifest releases', () => {
    expect(APP_VERSION).toBe(pkg.version);
  });
});
