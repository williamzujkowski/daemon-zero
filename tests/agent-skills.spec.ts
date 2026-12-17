/**
 * The agent runbooks (#761) stay findable and current: every `.claude/skills/<name>/SKILL.md` carries the frontmatter a
 * harness needs to load it, AGENTS.md's "Skills and runbooks" list names exactly the skills that exist, every repository
 * path the runbooks, docs/AGENT-WORKFLOW.md and the agent entry files name (and every `.claude/` path the other docs name)
 * still exists, every section they cite by name is a heading of the cited file, and every `make` target they name is in
 * the Makefile (#774). Reads files only.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const SKILLS_DIR = '.claude/skills';
const WORKFLOW_DOC = 'docs/AGENT-WORKFLOW.md';
// The files each harness loads first; every path they name is checked.
const ENTRY_DOCS = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
// Other docs that point agents at the runbooks; only their `.claude/` paths are checked, since their other paths are history.
const POINTING_DOCS = ['docs/TESTING.md', 'docs/RELEASE.md'];
const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

/** The text with CRLF and lone CR line ends read as LF, so a file saved on Windows parses the same. */
const lf = (text: string): string => text.replace(/\r\n?/g, '\n');

// The other keys Claude Code documents for a skill (code.claude.com/docs/en/skills, read 2026-12-16), so a valid key is
// accepted and a misspelt one is still refused.
const OPTIONAL_KEYS = ['when_to_use', 'argument-hint', 'arguments', 'disable-model-invocation', 'user-invocable',
  'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell',
  'metadata', 'license', 'compatibility'] as const;

// `name` follows the Agent Skills specification (agentskills.io/specification): at most 64 lowercase letters, digits and
// single inner hyphens. The description is what decides when a skill is used, so it must say so, within that spec's 1024.
const Frontmatter = z.strictObject({
  name: z.string().max(64).regex(/^[a-z0-9-]+$/).refine((name) => !/^-|-$|--/.test(name), 'a hyphen starts, ends or doubles'),
  description: z.string().min(80).max(1024),
  ...Object.fromEntries(OPTIONAL_KEYS.map((key) => [key, z.unknown().optional()])),
});

/** The frontmatter of a SKILL.md, or a message saying why it is unusable. */
function frontmatterProblem(dir: string, text: string): string | null {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(lf(text));
  if (match?.[1] === undefined) return `${dir}: no frontmatter block at the top`;
  let parsed: unknown;
  try {
    parsed = load(match[1]);
  } catch (error) {
    return `${dir}: frontmatter is not YAML (${String(error)})`;
  }
  const result = Frontmatter.safeParse(parsed);
  if (!result.success) return `${dir}: ${result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join('; ')}`;
  return result.data.name === dir ? null : `${dir}: name "${result.data.name}" differs from its directory`;
}

/** The skill names AGENTS.md's "Skills and runbooks" section lists by path. */
function listedSkills(agents: string): string[] {
  const section = /^## Skills and runbooks\n([\s\S]*?)(?=^## )/m.exec(agents)?.[1] ?? '';
  return [...section.matchAll(/`\.claude\/skills\/([^/`]+)\/SKILL\.md`/g)].map((found) => found[1] ?? '');
}

/** What differs between the skills on disk and the ones listed, each way. */
function listProblems(onDisk: readonly string[], listed: readonly string[]): string[] {
  const unlisted = onDisk.filter((name) => !listed.includes(name)).map((name) => `not listed in AGENTS.md: ${name}`);
  const missing = listed.filter((name) => !onDisk.includes(name)).map((name) => `listed in AGENTS.md but absent: ${name}`);
  const twice = listed.filter((name, at) => listed.indexOf(name) !== at).map((name) => `listed twice: ${name}`);
  return [...unlisted, ...missing, ...twice];
}

const REPO_ROOTS = ['.claude/', '.github/', 'docs/', 'scripts/', 'src/', 'tests/'];
const ROOT_FILES = new Set(['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'Makefile', 'mise.toml', 'osv-scanner.toml', 'package.json',
  'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'app.json', 'app.config.ts', 'vitest.config.mts', 'eslint.config.mjs']);

/**
 * Repository paths a markdown file names: inline code that is a concrete path (no placeholder, glob or space) under a
 * repository directory or a known root file, and relative link targets resolved from the file's directory. Fenced blocks
 * hold commands, so they are skipped.
 */
function namedPaths(file: string, text: string): string[] {
  const prose = lf(text).replace(/^```[\s\S]*?^```/gm, '');
  const code = [...prose.matchAll(/`([^`\n]+)`/g)].map((found) => found[1] ?? '')
    .map((span) => span.replace(/:[\d-]+$/, ''))
    .filter((span) => !/[<>*{}\s[\]$]/.test(span))
    .filter((span) => REPO_ROOTS.some((root) => span.startsWith(root)) || ROOT_FILES.has(span));
  const links = [...prose.matchAll(/\]\(([^)#\s]+)[^)]*\)/g)].map((found) => found[1] ?? '')
    .filter((target) => !/^[a-z]+:/.test(target))
    .map((target) => normalize(join(dirname(file), target)));
  return [...new Set([...code, ...links])];
}

/**
 * What a section citation can point at in a markdown file, fenced blocks skipped: its headings, and the bold run-in labels
 * that open a paragraph or list item (`**A save from a newer build (#736).**`), which the long docs use as subsections.
 */
function anchors(text: string): string[] {
  const prose = lf(text).replace(/^```[\s\S]*?^```/gm, '');
  const heads = [...prose.matchAll(/^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm)].map((found) => found[1] ?? '');
  const labels = [...prose.matchAll(/^(?:[-*] )?\*\*([^*]+?)\*\*/gm)].map((found) => (found[1] ?? '').replace(/\s+/g, ' ').replace(/[.:]$/, ''));
  return [...heads, ...labels];
}

/**
 * Sections a markdown file cites by name: a `.md` file (bare, in backticks or as a link target) followed, after an optional
 * comma or opening parenthesis, by one or more quoted names, as in `AGENTS.md, "Merge gate"` or
 * `TESTING.md ("Clocks", "What CI runs")`. Line breaks inside a citation are read as spaces; fenced blocks are skipped.
 */
function citedSections(text: string): { file: string; section: string }[] {
  const prose = lf(text).replace(/^```[\s\S]*?^```/gm, '').replace(/\s+/g, ' ');
  const found: { file: string; section: string }[] = [];
  for (const head of prose.matchAll(/([\w./-]+\.md)`?\)?,? \(?(?=")/g)) {
    const quoted = /"([^"]+)"/y;
    const between = /, | and /y;
    quoted.lastIndex = head.index + head[0].length;
    for (let name = quoted.exec(prose); name !== null; name = quoted.exec(prose)) {
      found.push({ file: head[1] ?? '', section: name[1] ?? '' });
      between.lastIndex = quoted.lastIndex;
      if (between.exec(prose) === null) break;
      quoted.lastIndex = between.lastIndex;
    }
  }
  return found;
}

/** A cited file as written, from the citing file's directory, or under docs/ (the runbooks write `TESTING.md` for docs/TESTING.md). */
function citedFile(from: string, cited: string, exists: (path: string) => boolean): string | null {
  const candidates = [normalize(join(dirname(from), cited)), normalize(cited), join('docs', cited)];
  return candidates.find((path) => exists(path)) ?? null;
}

/**
 * Citations whose section is not an anchor (heading or bold label) of the cited file. The anchor may add a parenthesised
 * tag the citation leaves out ("Test runtime budget" for "Test runtime budget (#505)").
 */
function sectionProblems(from: string, text: string, read: (path: string) => string | null): string[] {
  return citedSections(text).flatMap(({ file, section }) => {
    const path = citedFile(from, file, (candidate) => read(candidate) !== null);
    if (path === null) return [`${file}: no such file (cited for "${section}")`];
    const found = anchors(read(path) ?? '').some((anchor) => anchor === section || anchor.startsWith(`${section} (`));
    return found ? [] : [`${path}: no heading or bold label "${section}"`];
  });
}

/**
 * The known-flake table of ci-triage section 2 as signature and "Re-run candidate" cell, or a message if the section,
 * table or column is missing. AGENTS.md allows an empty `ci: re-run` commit only for a row marked as a candidate (#774).
 */
function rerunRows(triage: string): { signature: string; candidate: string }[] | string {
  const section = /^## 2\.[^\n]*\n([\s\S]*?)(?=^## )/m.exec(lf(triage))?.[1];
  if (section === undefined) return 'no section 2';
  const rows = section.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  const column = rows[0]?.indexOf('Re-run candidate') ?? -1;
  if (column < 0) return 'no "Re-run candidate" column';
  return rows.slice(2).map((cells) => ({ signature: cells[0] ?? '', candidate: cells[column] ?? '' }));
}

/** Rows not marked **Yes** or **No**, and the rows the maintainer's decision names that are not marked **No**. */
function rerunProblems(triage: string): string[] {
  const rows = rerunRows(triage);
  if (typeof rows === 'string') return [rows];
  if (rows.length === 0) return ['no rows'];
  const unmarked = rows.filter((row) => !/^\*\*(?:Yes|No)\*\*/.test(row.candidate)).map((row) => `unmarked: ${row.signature}`);
  const mustNot = rows.filter((row) => /packages\.microsoft\.com|15-minute job limit/.test(row.signature) && !row.candidate.startsWith('**No**'))
    .map((row) => `must not be a candidate: ${row.signature}`);
  return [...unmarked, ...mustNot];
}

// Every path read below is a skill directory listed from the repository or a path a tracked markdown file names.
/* eslint-disable security/detect-non-literal-fs-filename */
/** Make targets named in code (inline spans and fenced blocks, shell comments dropped): each word after `make` until one that is not a target. */
function makeTargets(text: string): string[] {
  const fenced = [...text.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((found) => found[1] ?? '');
  const inline = [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/`([^`\n]+)`/g)].map((found) => found[1] ?? '');
  const targets: string[] = [];
  for (const line of [...fenced, ...inline].flatMap((chunk) => chunk.split('\n'))) {
    const words = line.replace(/#.*$/, '').split(/\s+/);
    words.forEach((word, at) => {
      if (word !== 'make') return;
      for (const next of words.slice(at + 1)) {
        if (!/^[a-z][a-z0-9-]*$/.test(next)) break;
        targets.push(next);
      }
    });
  }
  return [...new Set(targets)];
}

/** The targets the Makefile defines. */
function makefileTargets(makefile: string): Set<string> {
  return new Set([...makefile.matchAll(/^([a-zA-Z0-9_-]+):/gm)].map((found) => found[1] ?? ''));
}

const skillDirs = readdirSync(SKILLS_DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const skillFile = (name: string): string => join(SKILLS_DIR, name, 'SKILL.md');

describe('agent skills', () => {
  it('has skills to check', () => {
    expect(skillDirs.length).toBeGreaterThan(0);
  });

  it.each(skillDirs)('%s has a SKILL.md with a name equal to its directory and a description of when to use it', (name) => {
    expect(existsSync(skillFile(name)), `${skillFile(name)} is missing`).toBe(true);
    expect(frontmatterProblem(name, readFileSync(skillFile(name), 'utf8'))).toBeNull();
  });

  it('AGENTS.md lists every skill once and no skill that does not exist', () => {
    expect(listProblems(skillDirs, listedSkills(readFileSync('AGENTS.md', 'utf8')))).toEqual([]);
  });

  it.each([...skillDirs.map(skillFile), WORKFLOW_DOC])('every repository path %s names exists', (file) => {
    const absent = namedPaths(file, readFileSync(file, 'utf8')).filter((path) => !existsSync(path));
    expect(absent).toEqual([]);
  });

  it.each(ENTRY_DOCS)('every repository path %s names exists', (file) => {
    const absent = namedPaths(file, readFileSync(file, 'utf8')).filter((path) => !existsSync(path));
    expect(absent).toEqual([]);
  });

  it.each(POINTING_DOCS)('every .claude/ path %s names exists', (file) => {
    const absent = namedPaths(file, readFileSync(file, 'utf8')).filter((path) => path.startsWith('.claude/') && !existsSync(path));
    expect(absent).toEqual([]);
  });

  it.each([...skillDirs.map(skillFile), WORKFLOW_DOC, ...ENTRY_DOCS])('every section %s cites by name is in the cited file', (file) => {
    const read = (path: string): string | null => (existsSync(path) ? readFileSync(path, 'utf8') : null);
    expect(sectionProblems(file, readFileSync(file, 'utf8'), read)).toEqual([]);
  });

  it('AGENTS.md does not call its rules or the workflow doc "current practice" (#774)', () => {
    // The merge order docs/AGENT-WORKFLOW.md describes is a rule ("Merge gate"); the label came back once already.
    expect(lf(readFileSync('AGENTS.md', 'utf8')).match(/^.*current practice.*$/gim) ?? []).toEqual([]);
  });

  it('ci-triage marks every known flake as a re-run candidate or not, and AGENTS.md limits re-runs to candidates', () => {
    expect(rerunProblems(readFileSync('.claude/skills/ci-triage/SKILL.md', 'utf8'))).toEqual([]);
    expect(readFileSync('AGENTS.md', 'utf8').replace(/\s+/g, ' ')).toContain('known flake signature that is marked as a re-run candidate');
  });

  it('GEMINI.md imports AGENTS.md, as CLAUDE.md does, so every harness reads the same rules', () => {
    expect(lf(readFileSync('GEMINI.md', 'utf8'))).toMatch(/^@\.\/AGENTS\.md$/m);
    expect(lf(readFileSync('CLAUDE.md', 'utf8'))).toMatch(/^@AGENTS\.md$/m);
  });

  it.each([...skillDirs.map(skillFile), WORKFLOW_DOC])('every make target %s names is in the Makefile', (file) => {
    const defined = makefileTargets(readFileSync('Makefile', 'utf8'));
    expect(makeTargets(readFileSync(file, 'utf8')).filter((target) => !defined.has(target))).toEqual([]);
  });
});

/* eslint-enable security/detect-non-literal-fs-filename */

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
