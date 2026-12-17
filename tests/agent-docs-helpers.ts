/**
 * Parsers for the agent-docs drift checks in tests/agent-skills.spec.ts: skill frontmatter, the AGENTS.md skill list,
 * repository paths, section citations and their anchors, the ci-triage re-run table and make targets. Pure functions of
 * the text they are given; the spec reads the files.
 */
import { createRequire } from 'node:module';
import { dirname, join, normalize } from 'node:path';
import { z } from 'zod';

const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

/** The text with CRLF and lone CR line ends read as LF, so a file saved on Windows parses the same. */
export const lf = (text: string): string => text.replace(/\r\n?/g, '\n');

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
export function frontmatterProblem(dir: string, text: string): string | null {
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
export function listedSkills(agents: string): string[] {
  const section = /^## Skills and runbooks\n([\s\S]*?)(?=^## )/m.exec(agents)?.[1] ?? '';
  return [...section.matchAll(/`\.claude\/skills\/([^/`]+)\/SKILL\.md`/g)].map((found) => found[1] ?? '');
}

/** What differs between the skills on disk and the ones listed, each way. */
export function listProblems(onDisk: readonly string[], listed: readonly string[]): string[] {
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
export function namedPaths(file: string, text: string): string[] {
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
export function anchors(text: string): string[] {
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
export function citedSections(text: string): { file: string; section: string }[] {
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
export function citedFile(from: string, cited: string, exists: (path: string) => boolean): string | null {
  const candidates = [normalize(join(dirname(from), cited)), normalize(cited), join('docs', cited)];
  return candidates.find((path) => exists(path)) ?? null;
}

/**
 * Citations whose section is not an anchor (heading or bold label) of the cited file. The anchor may add a parenthesised
 * tag the citation leaves out ("Test runtime budget" for "Test runtime budget (#505)").
 */
export function sectionProblems(from: string, text: string, read: (path: string) => string | null): string[] {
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
export function rerunRows(triage: string): { signature: string; candidate: string }[] | string {
  const section = /^## 2\.[^\n]*\n([\s\S]*?)(?=^## )/m.exec(lf(triage))?.[1];
  if (section === undefined) return 'no section 2';
  const rows = section.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  const column = rows[0]?.indexOf('Re-run candidate') ?? -1;
  if (column < 0) return 'no "Re-run candidate" column';
  return rows.slice(2).map((cells) => ({ signature: cells[0] ?? '', candidate: cells[column] ?? '' }));
}

/** Rows not marked **Yes** or **No**, and the rows the maintainer's decision names that are not marked **No**. */
export function rerunProblems(triage: string): string[] {
  const rows = rerunRows(triage);
  if (typeof rows === 'string') return [rows];
  if (rows.length === 0) return ['no rows'];
  const unmarked = rows.filter((row) => !/^\*\*(?:Yes|No)\*\*/.test(row.candidate)).map((row) => `unmarked: ${row.signature}`);
  const mustNot = rows.filter((row) => /packages\.microsoft\.com|15-minute job limit/.test(row.signature) && !row.candidate.startsWith('**No**'))
    .map((row) => `must not be a candidate: ${row.signature}`);
  return [...unmarked, ...mustNot];
}

/** Make targets named in code (inline spans and fenced blocks, shell comments dropped): each word after `make` until one that is not a target. */
export function makeTargets(text: string): string[] {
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
export function makefileTargets(makefile: string): Set<string> {
  return new Set([...makefile.matchAll(/^([a-zA-Z0-9_-]+):/gm)].map((found) => found[1] ?? ''));
}

