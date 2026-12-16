/**
 * The agent runbooks (#761) stay findable and current: every `.claude/skills/<name>/SKILL.md` carries the frontmatter a
 * harness needs to load it, AGENTS.md's "Skills and runbooks" list names exactly the skills that exist, and every repository
 * path the runbooks and docs/AGENT-WORKFLOW.md name, in backticks or as a link, still exists. Reads files only.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const SKILLS_DIR = '.claude/skills';
const WORKFLOW_DOC = 'docs/AGENT-WORKFLOW.md';
const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

// Claude Code reads `name` and `description`; the description is what decides when a skill is used, so it must say so.
const Frontmatter = z.strictObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  description: z.string().min(80).max(1024),
});

/** The frontmatter of a SKILL.md, or a message saying why it is unusable. */
function frontmatterProblem(dir: string, text: string): string | null {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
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
const ROOT_FILES = new Set(['AGENTS.md', 'CLAUDE.md', 'Makefile', 'mise.toml', 'osv-scanner.toml', 'package.json',
  'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'app.json', 'app.config.ts', 'vitest.config.mts', 'eslint.config.mjs']);

/**
 * Repository paths a markdown file names: inline code that is a concrete path (no placeholder, glob or space) under a
 * repository directory or a known root file, and relative link targets resolved from the file's directory. Fenced blocks
 * hold commands, so they are skipped.
 */
function namedPaths(file: string, text: string): string[] {
  const prose = text.replace(/^```[\s\S]*?^```/gm, '');
  const code = [...prose.matchAll(/`([^`\n]+)`/g)].map((found) => found[1] ?? '')
    .map((span) => span.replace(/:[\d-]+$/, ''))
    .filter((span) => !/[<>*{}\s[\]$]/.test(span))
    .filter((span) => REPO_ROOTS.some((root) => span.startsWith(root)) || ROOT_FILES.has(span));
  const links = [...prose.matchAll(/\]\(([^)#\s]+)[^)]*\)/g)].map((found) => found[1] ?? '')
    .filter((target) => !/^[a-z]+:/.test(target))
    .map((target) => normalize(join(dirname(file), target)));
  return [...new Set([...code, ...links])];
}

// Every path read below is a skill directory listed from the repository or a path a tracked markdown file names.
/* eslint-disable security/detect-non-literal-fs-filename */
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
});

/* eslint-enable security/detect-non-literal-fs-filename */

describe('the checks catch their mistakes', () => {
  const good = '---\nname: merge-pr\ndescription: Use when a PR may be ready to merge, to check the merge gate on the live head and merge it.\n---\n# x\n';

  it('accepts well-formed frontmatter', () => {
    expect(frontmatterProblem('merge-pr', good)).toBeNull();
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

  it('names concrete paths and links, and skips placeholders, globs and fenced commands', () => {
    const text = 'See `tests/x.spec.ts:12`, `docs/<date>.md`, `tests/sim*.spec.ts`, `make e2e` and [a](../AGENTS.md#y).\n'
      + '```bash\ncat src/nowhere.ts\n```\n';
    expect(namedPaths('docs/AGENT-WORKFLOW.md', text)).toEqual(['tests/x.spec.ts', 'AGENTS.md']);
  });
});
