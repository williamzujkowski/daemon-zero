/**
 * Dependabot policy (#788, maintainer decision on #745): React, React DOM, React Native and react-native-web (#810)
 * follow the Expo SDK, so Dependabot proposes only their patch updates; CodeQL's init and analyze steps must run one
 * version, so their bumps arrive as one grouped PR. Parsed from .github/dependabot.yml, so a renamed key or a dropped
 * entry fails here. The workflows are parsed as YAML too, so every `uses` GitHub would run is pinned (#806, #807).
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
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
// react-native-web joined in #810 (maintainer decision on #794): Dependabot proposed 0.22 against SDK 58's ~0.21.4, so
// its minor and major updates wait for the SDK 59 migration (#809); patches still flow.
const EXPO_SDK_PINNED = ['react', 'react-dom', 'react-native', 'react-native-web'] as const;
/** Every string under a `uses` key at any depth, as GitHub's YAML parser reads it: a quoted key, `uses :`, a folded or
 *  literal scalar and an anchor or alias all count, and a comment does not (#806, #807). */
const usesValues = (node: unknown, seen = new Set<object>()): string[] => {
  if (typeof node !== 'object' || node === null || seen.has(node)) return [];
  seen.add(node);
  return Object.entries(node).flatMap(([key, value]) =>
    [...(key.toLowerCase() === 'uses' && typeof value === 'string' ? [value] : []), ...usesValues(value, seen)]);
};
// Every use naming the action (or one of its sub-actions), pinned or not, so an unpinned or tag reference is seen too.
// A value that names the action anywhere but is not exactly `owner/repo[/path]@<ref>` (a space before the @, a line
// break, a prefix) is kept with an empty ref, so the pin check fails on it instead of skipping it (#816 reviews).
const actionUses = (action: string, text: string) => {
  const escaped = action.replace(/[.+?^${}()|[\]\\/]/g, '\\$&');
  const use = new RegExp(`^(${escaped}[^\\s@]*)(?:@([^\\s@]*))?$`, 'i');
  return usesValues(load(text)).flatMap((value) => {
    const trimmed = value.trim();
    if (!trimmed.toLowerCase().includes(action.toLowerCase())) return [];
    const found = use.exec(trimmed);
    return [{ line: `uses: ${trimmed}`, step: (found?.[1] ?? trimmed).toLowerCase(), ref: found?.[2] ?? '' }];
  });
};
const codeqlUses = (text: string) => actionUses('github/codeql-action', text);
const miseUses = (text: string) => actionUses('jdx/mise-action', text);
/** The uses whose ref is not a full 40-hex commit SHA: a tag, a branch, a short or overlong SHA, or no ref (#801). */
const notCommitPinned = (uses: readonly { line: string; ref: string }[]) =>
  uses.filter((use) => !/^[0-9a-f]{40}$/.test(use.ref)).map((use) => use.line);
/** The distinct refs the uses name: more than one means a bump reached only some of them (#807). */
const distinctRefs = (uses: readonly { ref: string }[]) => [...new Set(uses.map((use) => use.ref))].sort();
/** The uses whose step is not one of the expected names: a near miss such as `jdx/mise-actions` (#807). */
const otherSteps = (uses: readonly { line: string; step: string }[], steps: readonly string[]) =>
  uses.filter((use) => !steps.includes(use.step)).map((use) => use.line);
/** Every use of the action in any YAML file under .github: the workflows and any composite action (#806). */
const githubUses = (scan: (text: string) => ReturnType<typeof actionUses>, root = '.github') =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's .github folder or a fixture
  readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => /\.ya?ml$/i.test(name)).sort()
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- names listed from that folder
    .flatMap((name) => scan(readFileSync(join(root, name), 'utf8')).map((use) => ({ ...use, file: name })));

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
  it('ignores minor and major updates of the Expo-pinned packages and keeps their patches', () => {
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

  // The reviewed rule ignores major updates only: it keeps 7.x out (AGENTS.md: 7.x waits for Expo and typescript-eslint)
  // but does not hold TypeScript at 6.0.x, since a 6.x minor would still be proposed (#816 review N4). Widening it to
  // minor updates, or a `versions` list that also blocks security updates, is a policy change and fails here (#813).
  it('holds TypeScript back from major updates only', () => {
    const rules = (ecosystem('npm')?.ignore ?? []).filter((rule) => matches(rule['dependency-name'], 'typescript'));
    expect(pkg.devDependencies.typescript).toMatch(/^\d+\.\d+\.\d+$/);
    expect(rules).toHaveLength(1);
    expect(rules[0]?.versions).toBeUndefined();
    expect(rules[0]?.['update-types']).toEqual(['version-update:semver-major']);
  });

  // Pinned whole: an `update-types` or `applies-to` key would split or narrow the weekly dev-tooling PR (#813).
  it('groups the development dependencies by dependency type alone', () => {
    expect(ecosystem('npm')?.groups?.['dev-tooling']).toEqual({ 'dependency-type': 'development' });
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
    const uses = githubUses(codeqlUses);
    expect(uses.map((use) => use.file)).toContain('workflows/codeql.yml');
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
    const uses = githubUses(miseUses);
    expect(uses.map((use) => use.file)).toContain('workflows/ci.yml');
    expect(otherSteps(uses, ['jdx/mise-action'])).toEqual([]);
    expect(notCommitPinned(uses)).toEqual([]);
    expect(distinctRefs(uses), uses.map((use) => `${use.file}: ${use.line}`).join('\n')).toHaveLength(1);
  });

  it('rejects a tag pin, a short or 41-hex SHA, a near-miss name and uses split across two commits', () => {
    const [sha, other] = ['a'.repeat(40), 'b'.repeat(40)];
    const workflow = (...refs: string[]) => miseUses(refs.map((ref) => `      - uses: jdx/mise-action${ref}\n`).join(''));
    expect(notCommitPinned(workflow(`@${sha}`, `@${sha}`))).toEqual([]);
    expect(distinctRefs(workflow(`@${sha}`, `@${sha}`))).toEqual([sha]);
    for (const ref of ['@v5', '@v5.6.1', `@${sha.slice(0, 7)}`, `@${sha.slice(1)}`, `@${sha}a`, '']) {
      expect(notCommitPinned(workflow(`@${sha}`, ref)), ref || '(no ref)').toHaveLength(1);
    }
    expect(distinctRefs(workflow(`@${sha}`, `@${other}`, `@${sha}`))).toEqual([sha, other]);
    const quoted = miseUses("        uses: 'JDX/Mise-Action@v5' # tag\n");
    expect(quoted.map((use) => [use.step, use.ref])).toEqual([['jdx/mise-action', 'v5']]);
    expect(miseUses('      - uses: actions/checkout@v6\n')).toEqual([]);
    // A fully pinned near miss passes the pin checks, so only the step-name check stops it (#807).
    const nearMiss = miseUses(`      - uses: jdx/mise-actions@${sha}\n`);
    expect(notCommitPinned(nearMiss)).toEqual([]);
    expect(otherSteps(nearMiss, ['jdx/mise-action'])).toEqual([`uses: jdx/mise-actions@${sha}`]);
    expect(otherSteps(workflow(`@${sha}`), ['jdx/mise-action'])).toEqual([]);
  });
});

describe('uses read as YAML (#806, #807)', () => {
  const tag = (text: string) => miseUses(text).map((use) => [use.step, use.ref]);
  // Spellings a text match on `uses:` missed; GitHub's parser reads each as a use of the tag.
  it.each([
    ['an anchor and its alias', 'a:\n  uses: &mise jdx/mise-action@v5\nb:\n  uses: *mise\n', 2],
    ['a merge key', 'base: &base\n  uses: jdx/mise-action@v5\nstep:\n  <<: *base\n', 1],
    ['a double-quoted key', '      - "uses": jdx/mise-action@v5\n', 1],
    ['a single-quoted key', "      - 'uses': 'jdx/mise-action@v5'\n", 1],
    ['a space before the colon', '      - uses : jdx/mise-action@v5\n', 1],
    ['a folded scalar', '      - uses: >-\n          jdx/mise-action@v5\n', 1],
    ['a literal scalar', '      - uses: |\n          jdx/mise-action@v5\n', 1],
    ['a flow mapping', 'steps: [{uses: jdx/mise-action@v5}]\n', 1],
    // Not a gap: the text match ignored case too, and the YAML walk keeps that rather than trust GitHub's key casing.
    ['an upper-case key', '      - Uses: jdx/mise-action@v5\n', 1],
  ])('finds %s', (_name, text, count) => {
    expect(tag(text)).toEqual(Array.from({ length: count }, () => ['jdx/mise-action', 'v5']));
  });

  // A value that names the action but is not exactly `owner/repo[/path]@<ref>` is reported, not skipped, so it fails
  // the pin check: main's text match read `jdx/mise-action @v5` as an unpinned use (#816 reviews).
  it.each([
    ['a space before the @', '      - uses: jdx/mise-action @v5\n'],
    ['a quoted value with a space before the @', '      - uses: "jdx/mise-action @v5"\n'],
    ['a full SHA after a space', `      - uses: jdx/mise-action @${'a'.repeat(40)}\n`],
    ['the action and the ref on separate lines', '      - uses: |-\n          jdx/mise-action\n          @v5\n'],
    ['a prefix before the action', '      - uses: docker://jdx/mise-action@v5\n'],
    ['two @ signs', `      - uses: jdx/mise-action@v5@${'a'.repeat(40)}\n`],
  ])('fails the pin check for %s rather than skipping it', (_name, text) => {
    const uses = miseUses(text);
    expect(uses).toHaveLength(1);
    expect(notCommitPinned(uses)).toEqual([`uses: ${(load(text) as { uses: string }[])[0]?.uses.trim() ?? ''}`]);
  });

  it('reports a malformed CodeQL step the same way', () => {
    const uses = codeqlUses(`      - uses: github/codeql-action/init @${'a'.repeat(40)}\n`);
    expect(notCommitPinned(uses)).toHaveLength(1);
  });

  it('skips a commented-out use and text that is not a uses key', () => {
    expect(miseUses('      # - uses: jdx/mise-action@v5\n      - run: echo uses jdx/mise-action@v5\n')).toEqual([]);
  });

  it('fails on a file that is not YAML rather than reading no uses', () => {
    expect(() => miseUses('uses: [jdx/mise-action@v5\n')).toThrow();
  });

  /* eslint-disable security/detect-non-literal-fs-filename -- fixtures under this spec's own mkdtemp directory */
  const root = mkdtempSync(join(tmpdir(), 'daemon-dependabot-uses-'));
  afterAll(() => { rmSync(root, { recursive: true, force: true }); });
  it('reads every YAML file under .github, a composite action included', () => {
    mkdirSync(join(root, 'actions', 'setup'), { recursive: true });
    mkdirSync(join(root, 'workflows'));
    writeFileSync(join(root, 'actions', 'setup', 'action.yml'), 'runs:\n  steps:\n    - uses: jdx/mise-action@v5\n');
    writeFileSync(join(root, 'workflows', 'ci.yaml'), `jobs:\n  a:\n    steps:\n      - uses: jdx/mise-action@${'a'.repeat(40)}\n`);
    writeFileSync(join(root, 'workflows', 'notes.md'), 'uses: jdx/mise-action@v5\n');
    writeFileSync(join(root, 'workflows', 'extra.YML'), 'jobs:\n  b:\n    steps:\n      - uses: jdx/mise-action@v6\n');
    const uses = githubUses(miseUses, root);
    expect(uses.map((use) => [use.file, use.ref])).toEqual([
      [join('actions', 'setup', 'action.yml'), 'v5'], [join('workflows', 'ci.yaml'), 'a'.repeat(40)], [join('workflows', 'extra.YML'), 'v6'],
    ]);
    expect(notCommitPinned(uses)).toEqual(['uses: jdx/mise-action@v5', 'uses: jdx/mise-action@v6']);
  });
  /* eslint-enable security/detect-non-literal-fs-filename */
});
