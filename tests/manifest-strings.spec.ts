/** Self-test of the package.json markers the production export spec looks for (#787). */
import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { MANIFEST_MARKERS, manifestStringsIn, scriptCommands } from './manifest-strings';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
// The distinct `tsx scripts/<file>.ts` commands, found word by word rather than with the markers' regex: a command two
// scripts share is one marker, and a script that runs two commands gives two (#806).
const distinctCommands = (scripts: Readonly<Record<string, string>>) => new Set(Object.values(scripts).flatMap((value) => {
  const words = value.split(/\s+/);
  return words.flatMap((word, index) => {
    const next = words[index + 1] ?? '';
    return word === 'tsx' && /^scripts\/[\w.-]+\.ts$/.test(next) ? [`tsx ${next}`] : [];
  });
})).size;
// What Metro's minifier made of an imported package.json in a real export (#787): identifier keys lose their quotes.
const minified = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  return `{${Object.entries(value).map(([key, item]) => `${IDENTIFIER.test(key) ? key : JSON.stringify(key)}:${minified(item)}`).join(',')}}`;
};

describe('package.json markers (#787)', () => {
  it('covers every script, every pinned dependency and the packageManager pin', () => {
    const commands = distinctCommands(pkg.scripts);
    const count = Object.keys(pkg.scripts).length + Object.keys(pkg.dependencies).length
      + Object.keys(pkg.devDependencies).length + 2 + commands;
    expect(commands).toBeGreaterThan(0);
    expect(MANIFEST_MARKERS).toHaveLength(count);
    expect(MANIFEST_MARKERS.map((marker) => marker.label)).toContain(`dependency react: ${pkg.dependencies.react}`);
    expect(MANIFEST_MARKERS.map((marker) => marker.label)).toContain('script command tsx scripts/run-sim.ts');
  });

  it('counts a command two scripts share once and each command of a two-command script', () => {
    const scripts = { a: 'tsx scripts/one.ts && tsx scripts/two.ts dist', b: 'tsx scripts/one.ts', c: 'X=1 tsx scripts/one.ts -q' };
    expect(distinctCommands(scripts)).toBe(2);
    expect(scriptCommands(scripts).map((marker) => marker.label))
      .toEqual(['script command tsx scripts/one.ts', 'script command tsx scripts/two.ts']);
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
    expect(manifestStringsIn(`{"build:web":${JSON.stringify(pkg.scripts['build:web'])}}`))
      .toEqual([`script build:web: ${pkg.scripts['build:web']}`, 'script command tsx scripts/prepare-web-offline.ts']);
    expect(manifestStringsIn(`x="${pkg.packageManager}"`)).toEqual([`packageManager value ${pkg.packageManager}`]);
  });

  // A bundler that inlines JSON as an escaped string breaks every key-value pair; the script commands still show (#801).
  it('finds the manifest spelled as an escaped JSON.parse string by its script commands', () => {
    const escaped = `e.exports=JSON.parse(${JSON.stringify(JSON.stringify(pkg))})`;
    const labels = manifestStringsIn(escaped);
    const commands = MANIFEST_MARKERS.map((marker) => marker.label).filter((label) => label.startsWith('script command '));
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.filter((label) => !labels.includes(label))).toEqual([]);
    expect(manifestStringsIn('"build:web":"tsx scripts/prepare-web-offline.ts dist"'))
      .toContain('script command tsx scripts/prepare-web-offline.ts');
  });

  it('ignores names, versions and commands that are not manifest pairs', () => {
    for (const text of [
      `var version="${pkg.dependencies.react}";exports.version=version;`,
      `{reactx:"${pkg.dependencies.react}",xreact:"${pkg.dependencies.react}"}`,
      '{react:"0.0.1"}',
      'console.log("run expo start to begin")',
      '{name:"react",version:"1.0.0"}',
      'run tsx scripts/other.ts, npx tsx scripts/run-sim.tsx or xtsx scripts/run-sim.ts',
      // Each neighbour the command boundary rejects, not only a word character (#806).
      '.tsx scripts/run-sim.ts',
      '-tsx scripts/run-sim.ts',
      'tsx scripts/run-sim.ts.bak',
      'tsx scripts/run-sim.ts-old',
    ]) expect(manifestStringsIn(text), text).toEqual([]);
  });
});
