/** The agent-docs parsers in tests/agent-docs-helpers.ts catch the mistakes tests/agent-skills.spec.ts relies on them to find. */
import { describe, expect, it } from 'vitest';
import {
  citedSections, frontmatterProblem, listedSkills, listProblems, makefileTargets, makeTargets, namedPaths, rerunProblems,
  sectionProblems,
} from './agent-docs-helpers';

describe('the checks catch their mistakes', () => {
  const good = '---\nname: merge-pr\ndescription: Use when a PR may be ready to merge, to check the merge gate on the live head and merge it.\n---\n# x\n';

  it('accepts well-formed frontmatter', () => {
    expect(frontmatterProblem('merge-pr', good)).toBeNull();
  });

  it('accepts CRLF line ends and the other keys Claude Code documents', () => {
    expect(frontmatterProblem('merge-pr', good.replace(/\n/g, '\r\n'))).toBeNull();
    expect(frontmatterProblem('merge-pr', good.replace('---\n# x', 'allowed-tools: Bash(git:*) Read\nlicense: MIT\n---\n# x'))).toBeNull();
  });

  it('refuses a name longer than 64 characters or with a stray hyphen', () => {
    const long = 'a'.repeat(65);
    expect(frontmatterProblem(long, good.replace('name: merge-pr', `name: ${long}`))).toMatch(/name/);
    expect(frontmatterProblem('a'.repeat(64), good.replace('name: merge-pr', `name: ${'a'.repeat(64)}`))).toBeNull();
    expect(frontmatterProblem('merge--pr', good.replace('name: merge-pr', 'name: merge--pr'))).toMatch(/name/);
    expect(frontmatterProblem('merge-pr-', good.replace('name: merge-pr', 'name: merge-pr-'))).toMatch(/name/);
  });

  it('refuses a missing block, bad YAML, a short description, an extra key and a name that differs', () => {
    expect(frontmatterProblem('merge-pr', '# no frontmatter\n')).toMatch(/no frontmatter/);
    expect(frontmatterProblem('merge-pr', '---\nname: [unclosed\n---\n')).toMatch(/not YAML/);
    expect(frontmatterProblem('merge-pr', '---\nname: merge-pr\ndescription: Merge.\n---\n')).toMatch(/description/);
    expect(frontmatterProblem('merge-pr', good.replace('---\n# x', 'extra: 1\n---\n# x'))).toMatch(/extra|Unrecognized/i);
    expect(frontmatterProblem('merge', good)).toMatch(/differs from its directory/);
  });

  it('finds a skill missing from the list, a listed skill that is absent, and a duplicate', () => {
    expect(listProblems(['a', 'b'], ['a'])).toEqual(['not listed in AGENTS.md: b']);
    expect(listProblems(['a'], ['a', 'c'])).toEqual(['listed in AGENTS.md but absent: c']);
    expect(listProblems(['a'], ['a', 'a'])).toEqual(['listed twice: a']);
  });

  it('reads only the "Skills and runbooks" section of AGENTS.md', () => {
    const agents = '## Other\n`.claude/skills/x/SKILL.md`\n## Skills and runbooks\n- `.claude/skills/a/SKILL.md` - a\n## Next\n';
    expect(listedSkills(agents)).toEqual(['a']);
  });

  it('reads make targets from code only, several per command, and stops at a word that is not a target', () => {
    const text = 'To make a point, `make typecheck lint validate` and\n```bash\nmise exec -- make e2e E2E_ARGS=x # make no\n```\n';
    expect(makeTargets(text)).toEqual(['e2e', 'typecheck', 'lint', 'validate']);
    expect(makefileTargets('e2e: build-web ## x\n\techo\nverify: a b\n')).toEqual(new Set(['e2e', 'verify']));
  });

  it('names concrete paths and links, and skips placeholders, globs and fenced commands', () => {
    const text = 'See `tests/x.spec.ts:12`, `docs/<date>.md`, `tests/sim*.spec.ts`, `make e2e` and [a](../AGENTS.md#y).\n'
      + '```bash\ncat src/nowhere.ts\n```\n';
    expect(namedPaths('docs/AGENT-WORKFLOW.md', text)).toEqual(['tests/x.spec.ts', 'AGENTS.md']);
    expect(namedPaths('AGENTS.md', 'See `docs/x.md`.\r\n```\r\ncat src/nowhere.ts\r\n```\r\n')).toEqual(['docs/x.md']);
  });

  it('finds an unmarked flake row, a named row marked Yes, and a missing column', () => {
    const table = (rows: string): string => `## 2. Match\n\n| Signature | Cause | Re-run candidate | Handling |\n|---|---|---|---|\n${rows}\n## 3. Next\n`;
    expect(rerunProblems(table('| a | b | **Yes**, after x | c |\n| `packages.microsoft.com` 403 | b | **No** | c |'))).toEqual([]);
    expect(rerunProblems(table('| a | b | maybe | c |'))).toEqual(['unmarked: a']);
    expect(rerunProblems(table('| Unit shard cancelled at the 15-minute job limit | b | **Yes** | c |')))
      .toEqual(['must not be a candidate: Unit shard cancelled at the 15-minute job limit']);
    expect(rerunProblems('## 2. Match\n| Signature | Cause | Handling |\n|---|---|---|\n| a | b | c |\n## 3.\n')).toEqual(['no "Re-run candidate" column']);
    expect(rerunProblems('## 1. Only\n')).toEqual(['no section 2']);
  });

  it('reads section citations in every written form, across a line break, and not in fenced blocks', () => {
    const text = 'Rules: AGENTS.md ("Definition of done", "Code\nstandards"); TESTING.md, "Clocks"; `docs/A.md` "B" and\n'
      + '[AGENTS.md](../AGENTS.md), "Merge gate".\n```\nAGENTS.md "Fenced"\n```\n';
    expect(citedSections(text)).toEqual([
      { file: 'AGENTS.md', section: 'Definition of done' }, { file: 'AGENTS.md', section: 'Code standards' },
      { file: 'TESTING.md', section: 'Clocks' }, { file: 'docs/A.md', section: 'B' },
      { file: '../AGENTS.md', section: 'Merge gate' },
    ]);
  });

  it('finds a cited section that is not a heading, and a cited file that does not exist', () => {
    const files: Record<string, string> = {
      'AGENTS.md': '# T\n## Merge gate\n```\n## Fenced\n**Fenced label**\n```\nA **mid-line** word.\n',
      'docs/TESTING.md': '### Test runtime budget (#505)\r\n\r\n**A save from a newer\r\nbuild (#736).** Text\r\n- **Item.** x\r\n',
    };
    const read = (path: string): string | null => files[path] ?? null;
    const good = '[AGENTS.md](../AGENTS.md), "Merge gate"; TESTING.md "Test runtime budget", "A save from a newer build", "Item"';
    expect(sectionProblems('docs/W.md', good, read)).toEqual([]);
    expect(sectionProblems('docs/W.md', 'AGENTS.md, "Merge"; AGENTS.md "Fenced", "Fenced label", "mid-line"; NOPE.md "X"', read)).toEqual([
      'AGENTS.md: no heading or bold label "Merge"', 'AGENTS.md: no heading or bold label "Fenced"',
      'AGENTS.md: no heading or bold label "Fenced label"', 'AGENTS.md: no heading or bold label "mid-line"',
      'NOPE.md: no such file (cited for "X")',
    ]);
  });
});
