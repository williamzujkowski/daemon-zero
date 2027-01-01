/**
 * Every Expo-coupled dependency matches the installed Expo SDK, and the Android lane builds from that SDK's native
 * template (#809). #793 moved `expo` alone to 59 while react-native and the other expo-* stayed on 58 and the lane kept
 * the SDK 58 template; the release APK aborted natively at launch. This is the offline form of `expo install --check`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Manifest = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

const parse = (version: string): [number, number, number] | undefined => {
  const found = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return found ? [Number(found[1]), Number(found[2]), Number(found[3])] : undefined;
};

/** The three range forms bundledNativeModules.json uses: exact, `~x.y.z` and `^x.y.z`. Anything else does not match. */
const satisfies = (version: string, range: string): boolean => {
  const have = parse(version);
  const want = parse(range.replace(/^[~^]/, ''));
  if (!have || !want) return false;
  if (!range.startsWith('~') && !range.startsWith('^')) return have.join('.') === want.join('.');
  const fixed = range.startsWith('~') || want[0] === 0 ? 2 : 1;
  if (have.slice(0, fixed).join('.') !== want.slice(0, fixed).join('.')) return false;
  return have[0] * 1e12 + have[1] * 1e6 + have[2] >= want[0] * 1e12 + want[1] * 1e6 + want[2];
};

/** Each dependency the SDK lists, with its range, that the manifest pins outside that range. */
const misaligned = (manifest: Manifest, bundled: Record<string, string>): string[] =>
  Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).flatMap(([name, pinned]) => {
    const range = bundled[name];
    return range !== undefined && !satisfies(pinned, range) ? [`${name}@${pinned} (SDK wants ${range})`] : [];
  });

/** The `template_version=` the Android lane downloads, or undefined when the line is missing or not one version. */
const laneTemplate = (script: string): string | undefined =>
  /^template_version=(\d+\.\d+\.\d+)$/m.exec(script)?.[1];

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;
const expoPin = manifest.dependencies?.expo ?? '';

describe('range matching', () => {
  it('reads exact, tilde and caret ranges as expo install does', () => {
    expect(satisfies('0.89.1', '0.89.1')).toBe(true);
    expect(satisfies('0.88.2', '0.89.1')).toBe(false);
    expect(satisfies('59.0.3', '~59.0.2')).toBe(true);
    expect(satisfies('59.1.0', '~59.0.2')).toBe(false);
    expect(satisfies('59.0.1', '~59.0.2')).toBe(false);
    expect(satisfies('58.0.21', '~59.0.2')).toBe(false);
    expect(satisfies('5.12.0', '^5.11.1')).toBe(true);
    expect(satisfies('6.0.0', '^5.11.1')).toBe(false);
    expect(satisfies('0.22.1', '^0.22.0')).toBe(true);
    expect(satisfies('0.23.0', '^0.22.0')).toBe(false);
    expect(satisfies('~59.0.3', '~59.0.3')).toBe(false);
    expect(satisfies('59.0.3', '>=59')).toBe(false);
  });

  it('names every package of a partial SDK bump like #793', () => {
    const bundled = { 'react-native': '0.89.1', 'expo-audio': '~59.0.3', 'react-native-web': '0.22.0', zod: '~1.0.0' };
    const partial = { dependencies: { expo: '59.0.1', 'react-native': '0.88.2', 'expo-audio': '58.0.12',
      'react-native-web': '0.21.4' } };
    expect(misaligned(partial, bundled)).toEqual([
      'react-native@0.88.2 (SDK wants 0.89.1)', 'expo-audio@58.0.12 (SDK wants ~59.0.3)',
      'react-native-web@0.21.4 (SDK wants 0.22.0)',
    ]);
  });

  it('reads only a single exact template version from the lane', () => {
    expect(laneTemplate('a=1\ntemplate_version=59.0.5\n')).toBe('59.0.5');
    expect(laneTemplate('template_version=${V}\n')).toBeUndefined();
    expect(laneTemplate('# template_version=59.0.5\n')).toBeUndefined();
  });
});

describe('this checkout', () => {
  it('pins expo exactly and installs that version', () => {
    expect(parse(expoPin), 'expo must be an exact pin').toBeDefined();
    const installed = JSON.parse(readFileSync('node_modules/expo/package.json', 'utf8')) as { version: string };
    expect(installed.version).toBe(expoPin);
  });

  it('pins every Expo-coupled dependency inside the installed SDK\'s bundledNativeModules.json', () => {
    const bundled = JSON.parse(readFileSync('node_modules/expo/bundledNativeModules.json', 'utf8')) as Record<string, string>;
    expect(bundled['react-native'], 'the SDK lists react-native').toBeDefined();
    expect(misaligned(manifest, bundled)).toEqual([]);
  });

  it('builds the Android release from the native template of the same SDK major', () => {
    const template = laneTemplate(readFileSync('scripts/android-release-ci.sh', 'utf8'));
    expect(template, 'scripts/android-release-ci.sh template_version').toBeDefined();
    expect(template?.split('.')[0]).toBe(expoPin.split('.')[0]);
  });
});
