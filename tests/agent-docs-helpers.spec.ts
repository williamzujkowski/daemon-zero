/** The agent-docs parsers in tests/agent-docs-helpers.ts catch the mistakes tests/agent-skills.spec.ts relies on them to find. */
import { describe, expect, it } from 'vitest';
import {
  anchors, citedSections, frontmatterProblem, links, listedSkills, listProblems, makefileTargets, makeTargets, namedPaths,
  rerunProblems, sectionProblems,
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
    const table = (rows: string): string => `## 2. Match\n\n| Id | Signature | Cause | Re-run candidate | Handling |\n|---|---|---|---|---|\n${rows}\n## 3. Next\n`;
    const named = '| `apt-source` | `packages.microsoft.com` 403 | b | **No** | c |\n| `shard-timeout` | 15-minute job limit | b | **No** | c |';
    expect(rerunProblems(table(`| \`a\` | a | b | **Yes**, after x | c |\n${named}`))).toEqual([]);
    expect(rerunProblems(table(`| \`a\` | a | b | maybe | c |\n${named}`))).toEqual(['unmarked: a']);
    expect(rerunProblems(table(named.replace(/\*\*No\*\* \| c \|$/, '**Yes** | c |'))))
      .toEqual(['must not be a candidate: shard-timeout']);
    expect(rerunProblems('## 2. Match\n| Id | Signature | Cause | Handling |\n|---|---|---|---|\n| `a` | a | b | c |\n## 3.\n'))
      .toEqual(['no "Re-run candidate" column']);
    expect(rerunProblems('## 2. Match\n| Signature | Re-run candidate |\n|---|---|\n| a | **No** |\n## 3.\n')).toEqual(['no "Id" column first']);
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

describe('the parsers hold the #778 follow-ups', () => {
  it('reads a heading in linear time, even one with a long run of inner blanks (#778 N1)', () => {
    const line = `# a${' '.repeat(2000)}x\n`;
    const started = performance.now();
    expect(anchors(line)).toEqual([`a${' '.repeat(2000)}x`]);
    // Generous: the linear form takes well under a millisecond; the old lazy form took about 5 s here (#778).
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('keeps a "#" that ends a heading word and drops only a closing sequence (#778 N2)', () => {
    expect(anchors('## Using C#\n## Closed ##  \n## Hash # inside\n#NoSpace\n## ##\n')).toEqual(['Using C#', 'Closed', 'Hash # inside']);
  });

  it('reads no citation from inline code, a link title, a URL or an angle-bracket URL (#778 N3)', () => {
    expect(citedSections('Run `rg docs/TESTING.md "Nope"` here.')).toEqual([]);
    expect(citedSections('See [a](AGENTS.md "Some title") and [b](../AGENTS.md \'T\').')).toEqual([]);
    expect(citedSections('[t](https://github.com/o/r/blob/main/docs/TESTING.md), "Clocks"')).toEqual([]);
    expect(citedSections('<https://example.com/AGENTS.md> "Clocks"')).toEqual([]);
    expect(citedSections('AGENTS.md `code` "X"')).toEqual([]);
  });

  it('reads an angle-bracket link target and curly quotes as citations', () => {
    expect(citedSections('[AGENTS.md](<../AGENTS.md>), "Merge gate"; TESTING.md \u201cClocks\u201d')).toEqual([
      { file: '../AGENTS.md', section: 'Merge gate' }, { file: 'TESTING.md', section: 'Clocks' },
    ]);
    expect(namedPaths('docs/W.md', 'See [x](<../nope file.md>) and [y](<A.md#z>).')).toEqual(['nope file.md', 'docs/A.md']);
  });

  it('reads every name joined by ", " or " and " (#778 N7)', () => {
    expect(citedSections('AGENTS.md "A" and "B", "C" or "D"')).toEqual([
      { file: 'AGENTS.md', section: 'A' }, { file: 'AGENTS.md', section: 'B' }, { file: 'AGENTS.md', section: 'C' },
    ]);
  });

  it('leaves the forms its header says it does not read unread (#778 N4)', () => {
    // These are documented as unchecked; if one becomes checked, update the header comments with it.
    for (const text of ['AGENTS.md section "X"', 'AGENTS.md\'s "X"', '"X" in AGENTS.md', 'AGENTS.md: "X"', 'AGENTS.md \'X\'',
      'AGENTS.md laws 2 and 5, "X"', 'docs\\TESTING.md "X"', '**AGENTS.md**, "X"', 'see:AGENTS.md, "X"']) {
      expect(citedSections(text), text).toEqual([]);
    }
  });

  it('reads the skill list from a CRLF AGENTS.md (#778 N6)', () => {
    const agents = '## Skills and runbooks\n- `.claude/skills/a/SKILL.md` - a\n## Next\n';
    expect(listedSkills(agents.replace(/\n/g, '\r\n'))).toEqual(['a']);
  });

  it('keys the must-be-No rows on their id, so a reworded row cannot become a candidate (#778 N5)', () => {
    const table = (rows: string): string => `## 2. Match\n\n| Id | Signature | Cause | Re-run candidate | Handling |\n|---|---|---|---|---|\n${rows}\n## 3. Next\n`;
    const shard = '| `shard-timeout` | long shard | b | **No** | c |';
    const apt = (mark: string): string => `| \`apt-source\` | some reworded apt failure | b | ${mark} | c |`;
    expect(rerunProblems(table(`${apt('**No**')}\n${shard}`))).toEqual([]);
    expect(rerunProblems(table(`${apt('**Yes**')}\n${shard}`))).toEqual(['must not be a candidate: apt-source']);
    expect(rerunProblems(table(shard))).toEqual(['missing row: apt-source']);
    expect(rerunProblems(table(`${apt('**No**')}\n${shard}\n${shard}`))).toEqual(['id twice: shard-timeout']);
    expect(rerunProblems(table(`${apt('**No**')}\n${shard}\n| | x | b | **Yes** | c |`))).toEqual(['no id: x']);
  });
});

describe('the parsers hold the #782 follow-ups', () => {
  // The regex links() replaced, kept as the oracle for what a link is.
  const LINK = /\]\((?:<([^>\n]*)>|([^)\s]*))[^)]*\)/g;
  const oracle = (text: string) => [...text.matchAll(LINK)]
    .map((found) => ({ start: found.index, end: found.index + found[0].length, target: found[1] ?? found[2] ?? '' }));

  it('reads the same links as the regex it replaced, on every short mix of the characters that matter (#782 N1)', () => {
    const alphabet = ['](', ')', '<', '>', ' ', '\n', 'a', '#', '\t', ']', '('];
    // A fixed linear congruential sequence, so a failure names an input that reproduces.
    let seed = 7;
    const pick = (): string => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return alphabet[seed % alphabet.length] ?? '';
    };
    for (let round = 0; round < 20_000; round += 1) {
      const text = Array.from({ length: 1 + (round % 14) }, pick).join('');
      expect(links(text), JSON.stringify(text)).toEqual(oracle(text));
    }
    for (const text of ['[a](b) [c](<d e> "t") [f](<g)h>) [i](<j\nk>) l', '](<a)](<b)](<c)>', '](x](y)z)']) {
      expect(links(text), text).toEqual(oracle(text));
    }
  });

  it('reads a long run of link openers without a close in linear time (#782 N1)', () => {
    // The review's inputs: about 8 s and 17 s each through the regex on Node 26 (review 7796312434). Then two that would
    // make a scanner quadratic if it searched again from each start: a `>` only at the end, and a line break after each `<`.
    // The last has a long tail after the `>` with no `)`: a scanner that looked for the `)` after a `>` with the same finder
    // as the first `)` would scan that tail once per start (#836 N-A).
    for (const text of [']('.repeat(2000), '](<'.repeat(2000), `${'](<)'.repeat(20_000)}>`, '](<\n'.repeat(20_000),
      `${'](<)'.repeat(20_000)}>${'a'.repeat(4_000_000)}`]) {
      const started = performance.now();
      expect(namedPaths('docs/W.md', text)).toEqual(text.includes(')') ? ['docs/<'] : []);
      expect(citedSections(`${text} AGENTS.md "X"`)).toEqual([{ file: 'AGENTS.md', section: 'X' }]);
      // Generous: each input takes tens of milliseconds here (25-116 ms per input in the #839 reviews).
      expect(performance.now() - started, JSON.stringify(text.slice(0, 6))).toBeLessThan(1000);
    }
  });

  it('matches a cited name holding inline code to a heading holding the same code (#782 N2)', () => {
    const files: Record<string, string> = { 'AGENTS.md': '# T\n## The `make verify` gate\n## Content (`src/content/`)\n**The `x` label.** y\n' };
    const read = (path: string): string | null => files[path] ?? null;
    expect(sectionProblems('W.md', 'AGENTS.md, "The `make verify` gate", "Content", "The `x` label"', read)).toEqual([]);
    expect(sectionProblems('W.md', 'AGENTS.md, "Content (`src/content/`)"', read)).toEqual([]);
    expect(sectionProblems('W.md', 'AGENTS.md, "The `make` gate", "The `y` label"', read)).toEqual([
      'AGENTS.md: no heading or bold label "The `make` gate"', 'AGENTS.md: no heading or bold label "The `y` label"',
    ]);
    expect(citedSections('AGENTS.md "The `a"b` gate" and "`docs/A.md` notes"')).toEqual([
      { file: 'AGENTS.md', section: 'The `a"b` gate' }, { file: 'AGENTS.md', section: 'docs/A.md notes' },
    ]);
  });

  it('reads an id only from a lower-case id in backticks (#782 N3)', () => {
    const table = (rows: string): string => `## 2. Match\n\n| Id | Signature | Cause | Re-run candidate | Handling |\n|---|---|---|---|---|\n${rows}\n## 3. Next\n`;
    const named = '| `apt-source` | a | b | **No** | c |\n| `shard-timeout` | s | b | **No** | c |';
    expect(rerunProblems(table(`| apt-stall | x | b | **Yes** | c |\n${named}`))).toEqual(['no id: x']);
    expect(rerunProblems(table(`| \`Apt-Stall\` | x | b | **Yes** | c |\n${named}`))).toEqual(['no id: x']);
    expect(rerunProblems(table(`| \`apt stall\` | x | b | **Yes** | c |\n${named}`))).toEqual(['no id: x']);
    expect(rerunProblems(table(named.replace('`apt-source`', 'apt-source')))).toEqual(['no id: a', 'missing row: apt-source']);
  });
});

describe('the parsers hold the #835 follow-ups', () => {
  it('matches a heading holding a `.md` path in code to the citation that names it (#835 N1)', () => {
    // Citation prose unwraps a code span that is just a `.md` path, so the heading's backticks must go before comparing.
    const files: Record<string, string> = { 'AGENTS.md': '# T\n## `docs/A.md` notes\n**See `docs/B.md`.** x\n' };
    const read = (path: string): string | null => files[path] ?? null;
    expect(sectionProblems('W.md', 'AGENTS.md, "`docs/A.md` notes" and "See `docs/B.md`"', read)).toEqual([]);
    expect(sectionProblems('W.md', 'AGENTS.md, "docs/A.md notes"', read)).toEqual([]);
    expect(sectionProblems('W.md', 'AGENTS.md, "`docs/C.md` notes"', read)).toEqual(['AGENTS.md: no heading or bold label "docs/C.md notes"']);
  });

  it('reads a raw U+0002 in a document as text, not as a code-span mark (#835 N4)', () => {
    expect(citedSections('AGENTS.md "a \u0002%zz\u0002 b"')).toEqual([{ file: 'AGENTS.md', section: 'a \ufffd%zz\ufffd b' }]);
    expect(citedSections('AGENTS.md "x \u0002" and "`y`"')).toEqual([{ file: 'AGENTS.md', section: 'x \ufffd' }, { file: 'AGENTS.md', section: '`y`' }]);
  });
});
