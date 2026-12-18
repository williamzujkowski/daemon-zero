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
// Every `uses:` naming the action (or one of its sub-actions), pinned or not, quoted or not, so an unpinned or tag
// reference is seen too.
const actionUses = (action: string, text: string) =>
  [...text.matchAll(new RegExp(`uses:\\s*['"]?(${action.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')}[^\\s'"@]*)@?([^\\s'"#]*)`, 'gi'))]
    .map((use) => ({ line: use[0], step: (use[1] ?? '').toLowerCase(), ref: use[2] ?? '' }));
const codeqlUses = (text: string) => actionUses('github/codeql-action', text);
const miseUses = (text: string) => actionUses('jdx/mise-action', text);
/** The uses whose ref is not a full 40-hex commit SHA: a tag, a branch, a short or overlong SHA, or no ref (#801). */
const notCommitPinned = (uses: readonly { line: string; ref: string }[]) =>
  uses.filter((use) => !/^[0-9a-f]{40}$/.test(use.ref)).map((use) => use.line);
/** The distinct refs the uses name: more than one means a bump reached only some of them (#807). */
const distinctRefs = (uses: readonly { ref: string }[]) => [...new Set(uses.map((use) => use.ref))].sort();
const WORKFLOW_DIR = '.github/workflows';
/** Every use of the action across the repository's workflow files. */
const workflowUses = (scan: (text: string) => ReturnType<typeof actionUses>) => readdirSync(WORKFLOW_DIR)
  .filter((name) => /\.ya?ml$/.test(name))
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- names listed from the repository's workflow folder
  .flatMap((name) => scan(readFileSync(`${WORKFLOW_DIR}/${name}`, 'utf8')).map((use) => ({ ...use, file: name })));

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
    expect(names).toEqual([...EXPO_SDK_PINNED, ...EXPO_SDK_PINNED_WEB, 'typescript'].sort());
  });
});

// react-native-web follows the Expo SDK too: Dependabot proposed 0.22 against SDK 58's ~0.21.4 (#794). Maintainer
// decision on #794 (#810): its minor and major updates wait for the SDK 59 migration (#809); patches still flow.
const EXPO_SDK_PINNED_WEB = ['react-native-web'] as const;

describe('npm updates: react-native-web (#810)', () => {
  it('ignores minor and major updates of react-native-web and keeps its patches', () => {
    const ignore = ecosystem('npm')?.ignore ?? [];
    for (const name of EXPO_SDK_PINNED_WEB) {
      expect(pkg.dependencies[name], name).toMatch(/^\d+\.\d+\.\d+$/);
      const rules = ignore.filter((rule) => matches(rule['dependency-name'], name));
      expect(rules, name).toHaveLength(1);
      expect(rules[0]?.versions, name).toBeUndefined();
      expect([...(rules[0]?.['update-types'] ?? [])].sort(), name)
        .toEqual(['version-update:semver-major', 'version-update:semver-minor']);
    }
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
    const uses = workflowUses(codeqlUses);
    expect(uses.map((use) => use.file)).toContain('codeql.yml');
    expect(uses.map((use) => use.step).sort()).toEqual([...CODEQL_STEPS].sort());
    expect(notCommitPinned(uses)).toEqual([]);
    expect(distinctRefs(uses)).toHaveLength(1);
  });

  // The per-use check above must catch one shared tag too: the one-commit Set check alone would pass it (#801).
  it('rejects a CodeQL step pinned to a tag or to anything but a full 40-hex SHA', () => {
    const sha = 'a'.repeat(40);
    const workflow = (ref: string) => codeqlUses(`steps:\n  - uses: github/codeql-action/init${ref}\n`);
    expect(notCommitPinned(workflow(`@${sha}`))).toEqual([]);
    for (const ref of ['@v4', '@v4.31.2', '@main', `@${sha.slice(1)}`, `@${sha}a`, `@${'g'.repeat(40)}`, `@${sha.toUpperCase()}`, '']) {
      expect(notCommitPinned(workflow(ref)), ref || '(no ref)').toHaveLength(1);
    }
    // init and analyze on two different full SHAs: each is pinned, but a bump reached only one of them (#806).
    const split = codeqlUses(`  - uses: github/codeql-action/init@${sha}\n  - uses: github/codeql-action/analyze@${'b'.repeat(40)}\n`);
    expect(notCommitPinned(split)).toEqual([]);
    expect(distinctRefs(split)).toHaveLength(2);
    const quotedTag = codeqlUses("      - uses: 'GitHub/CodeQL-Action/analyze@v4' # tag\n");
    expect(quotedTag.map((use) => [use.step, use.ref])).toEqual([['github/codeql-action/analyze', 'v4']]);
    expect(notCommitPinned(quotedTag)).toHaveLength(1);
  });
});

describe('jdx/mise-action pins (#807)', () => {
  // Every job that installs the mise toolchain must run the same reviewed action commit: a Dependabot bump that
  // reached only some uses (or a hand edit back to an older SHA) would run two versions of the installer.
  it('pins every mise-action use in the workflows to one full commit SHA', () => {
    const uses = workflowUses(miseUses);
    expect(uses.map((use) => use.file)).toContain('ci.yml');
    expect(new Set(uses.map((use) => use.step))).toEqual(new Set(['jdx/mise-action']));
    expect(notCommitPinned(uses)).toEqual([]);
    expect(distinctRefs(uses), uses.map((use) => `${use.file}: ${use.line}`).join('\n')).toHaveLength(1);
  });

  it('rejects a tag pin, a short SHA and uses split across two commits', () => {
    const [sha, other] = ['a'.repeat(40), 'b'.repeat(40)];
    const workflow = (...refs: string[]) => miseUses(refs.map((ref) => `      - uses: jdx/mise-action${ref}\n`).join(''));
    expect(notCommitPinned(workflow(`@${sha}`, `@${sha}`))).toEqual([]);
    expect(distinctRefs(workflow(`@${sha}`, `@${sha}`))).toEqual([sha]);
    for (const ref of ['@v5', '@v5.6.1', `@${sha.slice(0, 7)}`, `@${sha.slice(1)}`, '']) {
      expect(notCommitPinned(workflow(`@${sha}`, ref)), ref || '(no ref)').toHaveLength(1);
    }
    expect(distinctRefs(workflow(`@${sha}`, `@${other}`, `@${sha}`))).toEqual([sha, other]);
    const quoted = miseUses("        uses: 'JDX/Mise-Action@v5' # tag\n");
    expect(quoted.map((use) => [use.step, use.ref])).toEqual([['jdx/mise-action', 'v5']]);
    expect(miseUses('      - uses: actions/checkout@v6\n')).toEqual([]);
  });
});
