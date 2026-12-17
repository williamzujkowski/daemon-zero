/** Self-test of the package.json markers the production export spec looks for (#787). */
import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { MANIFEST_MARKERS, manifestStringsIn } from './manifest-strings';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
// What Metro's minifier made of an imported package.json in a real export (#787): identifier keys lose their quotes.
const minified = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  return `{${Object.entries(value).map(([key, item]) => `${IDENTIFIER.test(key) ? key : JSON.stringify(key)}:${minified(item)}`).join(',')}}`;
};

describe('package.json markers (#787)', () => {
  it('covers every script, every pinned dependency and the packageManager pin', () => {
    const count = Object.keys(pkg.scripts).length + Object.keys(pkg.dependencies).length
      + Object.keys(pkg.devDependencies).length + 2;
    expect(MANIFEST_MARKERS).toHaveLength(count);
    expect(MANIFEST_MARKERS.map((marker) => marker.label)).toContain(`dependency react: ${pkg.dependencies.react}`);
  });

  it('finds every marker in the manifest as JSON text and as minified JavaScript', () => {
    const all = MANIFEST_MARKERS.map((marker) => marker.label);
    expect(manifestStringsIn(`module.exports = ${JSON.stringify(pkg, null, 2)};`)).toEqual(all);
    expect(manifestStringsIn(`e.exports=${minified(pkg)}`)).toEqual(all);
  });

  it('finds a single dependency pin, script or packageManager pin on its own', () => {
    expect(manifestStringsIn(`{react:"${pkg.dependencies.react}"}`)).toEqual([`dependency react: ${pkg.dependencies.react}`]);
    expect(manifestStringsIn(`{'react-native': '${pkg.dependencies['react-native']}'}`))
      .toEqual([`dependency react-native: ${pkg.dependencies['react-native']}`]);
    expect(manifestStringsIn(`{"build:web":${JSON.stringify(pkg.scripts['build:web'])}}`)).toEqual([`script build:web: ${pkg.scripts['build:web']}`]);
    expect(manifestStringsIn(`x="${pkg.packageManager}"`)).toEqual([`packageManager value ${pkg.packageManager}`]);
  });

  it('ignores names, versions and commands that are not manifest pairs', () => {
    for (const text of [
      `var version="${pkg.dependencies.react}";exports.version=version;`,
      `{reactx:"${pkg.dependencies.react}",xreact:"${pkg.dependencies.react}"}`,
      '{react:"0.0.1"}',
      'console.log("run expo start to begin")',
      '{name:"react",version:"1.0.0"}',
    ]) expect(manifestStringsIn(text), text).toEqual([]);
  });
});
