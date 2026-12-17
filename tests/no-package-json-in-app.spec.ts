/** The app bundle must not carry package.json (#784): Metro ships an imported JSON file whole,
 *  scripts and toolchain pins included, to show one string. The version comes from a constant
 *  that this spec keeps equal to the manifest. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { APP_VERSION } from '../src/ui/appVersion';

const ROOT = join(__dirname, '..');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
// A module specifier ending in package.json, in an import, export-from, require or dynamic import.
const MANIFEST_IMPORT = /(?:\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(\s*|\bimport\s+)['"][^'"]*package\.json['"]/;

function sources(dir: string): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- walks the repository's own src tree
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

describe('package.json stays out of the app bundle (#784)', () => {
  it('is not imported by any bundled module', () => {
    const files = [...sources(join(ROOT, 'src')), join(ROOT, 'App.tsx'), join(ROOT, 'index.ts')];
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
    ]) expect(line).toMatch(MANIFEST_IMPORT);
    expect("const label = 'package.json is a tooling file';").not.toMatch(MANIFEST_IMPORT);
  });

  it('shows the same version the manifest releases', () => {
    expect(APP_VERSION).toBe(pkg.version);
  });
});
