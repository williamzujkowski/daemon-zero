/**
 * Dependabot policy (#788, maintainer decision on #745): React, React DOM and React Native follow the Expo SDK, so
 * Dependabot proposes only their patch updates; CodeQL's init and analyze steps must run one version, so their bumps
 * arrive as one grouped PR. Parsed from .github/dependabot.yml, so a renamed key or a dropped entry fails here.
 */
import { readdirSync, readFileSync } from 'node:fs';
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
// The CodeQL group takes names only: `applies-to: security-updates`, `update-types` or `dependency-type` would split
// init and analyze bumps again (#765/#766), so any key beyond these fails (#791).
const CodeqlGroup = z.strictObject({
  patterns: z.array(z.string()).min(1), 'exclude-patterns': z.array(z.string()).optional(),
});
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
// Dependabot's `*` matches zero or more characters (docs.github.com, Dependabot options reference, `groups`), and it
// compares names without regard to case, so this does too (#791).
const matches = (pattern: string, name: string) =>
  new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('.*')}$`, 'i').test(name);
const EXPO_SDK_PINNED = ['react', 'react-dom', 'react-native'] as const;

describe('schedule and cooldown', () => {
  // Weekly, and a version update waits 3 days so its lockfile passes pnpm's one-day minimumReleaseAge (the header of
  // .github/dependabot.yml). Pinned whole: a lowered wait or an added per-semver key fails here (#791).
  for (const name of ['npm', 'github-actions']) {
    it(`${name} runs weekly with the 3-day cooldown`, () => {
      const entry = ecosystem(name);
      expect(entry?.['schedule'], name).toEqual({ interval: 'weekly' });
      expect(entry?.['cooldown'], name).toEqual({ 'default-days': 3 });
    });
  }
});

describe('name matching', () => {
  it('ignores case and treats `*` as any run of characters, as Dependabot does', () => {
    expect(matches('React-Native', 'react-native')).toBe(true);
    expect(matches('GitHub/CodeQL-Action/*', 'github/codeql-action/init')).toBe(true);
    expect(matches('react', 'react-dom')).toBe(false);
    expect(matches('github/codeql-action/*', 'github/codeql-action')).toBe(false);
  });
});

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
    const names = (ecosystem('npm')?.ignore ?? []).map((rule) => rule['dependency-name'].toLowerCase()).sort();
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

  it('keeps the CodeQL group to names only, so no update type or security split separates its steps', () => {
    const group = ecosystem('github-actions')?.groups?.['codeql-action'];
    expect(CodeqlGroup.safeParse(group).error?.issues ?? []).toEqual([]);
    for (const extra of [{ 'applies-to': 'security-updates' }, { 'update-types': ['patch'] }, { 'dependency-type': 'production' }]) {
      expect(CodeqlGroup.safeParse({ ...group, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
  });

  it('leaves other actions out of the CodeQL group', () => {
    const group = ecosystem('github-actions')?.groups?.['codeql-action'];
    for (const other of ['actions/checkout', 'github/codeql-action-extra', 'jdx/mise-action']) {
      expect((group?.patterns ?? []).some((pattern) => matches(pattern, other)), other).toBe(false);
    }
  });

  it('pins every CodeQL step the workflows use to one commit', () => {
    const dir = '.github/workflows';
    const workflows = readdirSync(dir).filter((name) => /\.ya?ml$/.test(name));
    expect(workflows).toContain('codeql.yml');
    // Every `uses:` naming codeql-action in any workflow, pinned or not, so an unpinned or tag reference fails too.
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- names listed from the repository's workflow folder
    const uses = workflows.flatMap((name) => [...readFileSync(`${dir}/${name}`, 'utf8')
      .matchAll(/uses:\s*['"]?(github\/codeql-action[^\s'"@]*)@?([^\s'"#]*)/gi)]);
    expect(uses.map((use) => use[1]?.toLowerCase()).sort()).toEqual([...CODEQL_STEPS].sort());
    for (const use of uses) expect(use[2], use[0]).toMatch(/^[0-9a-f]{40}$/);
    expect(new Set(uses.map((use) => use[2])).size).toBe(1);
  });
});
