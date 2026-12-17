/**
 * Dependabot policy (#788, maintainer decision on #745): React, React DOM and React Native follow the Expo SDK, so
 * Dependabot proposes only their patch updates; CodeQL's init and analyze steps must run one version, so their bumps
 * arrive as one grouped PR. Parsed from .github/dependabot.yml, so a renamed key or a dropped entry fails here.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import pkg from '../package.json';

const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));
const Ignore = z.strictObject({
  'dependency-name': z.string(), versions: z.array(z.string()).optional(), 'update-types': z.array(z.string()).optional(),
});
const Group = z.looseObject({ patterns: z.array(z.string()).optional(), 'exclude-patterns': z.array(z.string()).optional() });
const Update = z.looseObject({
  'package-ecosystem': z.string(), ignore: z.array(Ignore).optional(), groups: z.record(z.string(), Group).optional(),
});
const updates = z.object({ version: z.literal(2), updates: z.array(Update) })
  .parse(load(readFileSync('.github/dependabot.yml', 'utf8'))).updates;
const ecosystem = (name: string) => {
  const found = updates.filter((entry) => entry['package-ecosystem'] === name);
  expect(found, name).toHaveLength(1);
  return found[0];
};
// Dependabot's `*` matches zero or more characters (docs.github.com, Dependabot options reference, `groups`).
const matches = (pattern: string, name: string) =>
  new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('.*')}$`).test(name);
const EXPO_SDK_PINNED = ['react', 'react-dom', 'react-native'] as const;

describe('npm updates', () => {
  it('ignores minor and major updates of the Expo-pinned React packages and keeps their patches', () => {
    const ignore = ecosystem('npm')?.ignore ?? [];
    for (const name of EXPO_SDK_PINNED) {
      expect(pkg.dependencies[name], name).toMatch(/^\d+\.\d+\.\d+$/);
      const rules = ignore.filter((rule) => matches(rule['dependency-name'], name));
      expect(rules, name).toHaveLength(1);
      expect(rules[0]?.versions, name).toBeUndefined();
      expect([...(rules[0]?.['update-types'] ?? [])].sort(), name)
        .toEqual(['version-update:semver-major', 'version-update:semver-minor']);
    }
  });

  it('ignores nothing else beyond the recorded TypeScript hold', () => {
    const names = (ecosystem('npm')?.ignore ?? []).map((rule) => rule['dependency-name']).sort();
    expect(names).toEqual([...EXPO_SDK_PINNED, 'typescript'].sort());
  });
});

describe('github-actions updates', () => {
  // The names Dependabot gave the two steps in #765 and #766.
  const CODEQL_STEPS = ['github/codeql-action/init', 'github/codeql-action/analyze'];

  it('puts the CodeQL init and analyze steps in one group', () => {
    const groups = Object.entries(ecosystem('github-actions')?.groups ?? {});
    for (const step of CODEQL_STEPS) {
      const holding = groups.filter(([, group]) => (group.patterns ?? []).some((pattern) => matches(pattern, step))
        && !(group['exclude-patterns'] ?? []).some((pattern) => matches(pattern, step)));
      expect(holding.map(([name]) => name), step).toEqual(['codeql-action']);
    }
  });

  it('leaves other actions out of the CodeQL group', () => {
    const group = ecosystem('github-actions')?.groups?.['codeql-action'];
    for (const other of ['actions/checkout', 'github/codeql-action-extra', 'jdx/mise-action']) {
      expect((group?.patterns ?? []).some((pattern) => matches(pattern, other)), other).toBe(false);
    }
  });

  it('pins every CodeQL step the workflows use to one commit', () => {
    const workflow = readFileSync('.github/workflows/codeql.yml', 'utf8');
    const pins = [...workflow.matchAll(/uses: (github\/codeql-action\/[\w-]+)@([0-9a-f]{40})/g)];
    expect(pins.map((pin) => pin[1]).sort()).toEqual([...CODEQL_STEPS].sort());
    expect(new Set(pins.map((pin) => pin[2])).size).toBe(1);
  });
});
