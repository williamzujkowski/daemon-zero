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
  const section = /^## Skills and runbooks\n([\s\S]*?)(?=^## )/m.exec(lf(agents))?.[1] ?? '';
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

const FENCED = /^```[\s\S]*?^```/gm;

export interface Link { start: number; end: number; target: string }

/**
 * `text.indexOf(char, from)` for a caller whose `from` never decreases: the last position found is reused until a call
 * passes it, and a miss stays a miss, so all the calls together scan the text about once (#782 N1). -1 when there is none.
 */
function forwardFinder(text: string, char: string): (from: number) => number {
  let asked = -1;
  let found = -1;
  return (from) => {
    if (asked === -1 || from < asked || (found !== -1 && found < from)) found = text.indexOf(char, from);
    asked = from;
    return found;
  };
}

/**
 * Markdown links as `](` up to a `)`: the target is `<...>` (no `>` or line break inside) when a `)` follows its `>`,
 * else the run of characters before the first blank or `)`; anything after the target (a title) is dropped. This reads
 * what the regex `/\]\((?:<([^>\n]*)>|([^)\s]*))[^)]*\)/g` read, in linear time: that regex was cubic on a run of `](`
 * with no `)` (#782 N1). Each finder below is asked with positions that never decrease.
 */
export function links(prose: string): Link[] {
  const found: Link[] = [];
  const close = forwardFinder(prose, ')');
  const gt = forwardFinder(prose, '>');
  const newline = forwardFinder(prose, '\n');
  const closeAfterGt = forwardFinder(prose, ')');
  for (let at = prose.indexOf(']('); at !== -1; at = prose.indexOf('](', at)) {
    const from = at + 2;
    const end = close(from);
    // No `)` after this start means none after any later one either.
    if (end === -1) break;
    let link: Link | null = null;
    if (prose[from] === '<') {
      const angle = gt(from + 1);
      const line = newline(from + 1);
      const after = angle !== -1 && (line === -1 || angle < line) ? closeAfterGt(angle + 1) : -1;
      if (after !== -1) link = { start: at, end: after + 1, target: prose.slice(from + 1, angle) };
    }
    if (link === null) {
      let stop = from;
      while (stop < end && !/\s/.test(prose[stop] ?? '')) stop += 1;
      link = { start: at, end: end + 1, target: prose.slice(from, stop) };
    }
    found.push(link);
    at = link.end;
  }
  return found;
}

/** Markdown link targets, `#fragment` dropped. Fragment-only links give an empty target. */
function linkTargets(prose: string): string[] {
  return links(prose).map((link) => link.target.replace(/#.*$/, ''));
}

/**
 * Repository paths a markdown file names: inline code that is a concrete path (no placeholder, glob or space) under a
 * repository directory or a known root file, and relative link targets resolved from the file's directory. Fenced blocks
 * hold commands, so they are skipped.
 */
export function namedPaths(file: string, text: string): string[] {
  const prose = lf(text).replace(FENCED, '');
  const code = [...prose.matchAll(/`([^`\n]+)`/g)].map((found) => found[1] ?? '')
    .map((span) => span.replace(/:[\d-]+$/, ''))
    .filter((span) => !/[<>*{}\s[\]$]/.test(span))
    .filter((span) => REPO_ROOTS.some((root) => span.startsWith(root)) || ROOT_FILES.has(span));
  const links = linkTargets(prose).filter((target) => target !== '' && !/^[a-z]+:/.test(target))
    .map((target) => normalize(join(dirname(file), target)));
  return [...new Set([...code, ...links])];
}

/** A heading's text without trailing blanks or a closing sequence of `#`s, which CommonMark needs a blank before. */
function headingText(raw: string): string {
  const text = raw.trimEnd();
  const closing = /(?:^|[ \t])#+$/.exec(text);
  return (closing === null ? text : text.slice(0, closing.index)).trim();
}

/**
 * What a section citation can point at in a markdown file, fenced blocks skipped: its headings, and the bold run-in labels
 * that open a paragraph or list item (`**A save from a newer build (#736).**`), which the long docs use as subsections.
 */
export function anchors(text: string): string[] {
  const prose = lf(text).replace(FENCED, '');
  // Capture the whole line, then cut a closing `#` run in code: the lazy-capture regex this replaced backtracked
  // polynomially on long inner blank runs, and CommonMark keeps a `#` that is not preceded by a blank (`Using C#`) (#778).
  const heads = [...prose.matchAll(/^#{1,6}[ \t]+(.*)$/gm)].map((found) => headingText(found[1] ?? '')).filter((head) => head !== '');
  const labels = [...prose.matchAll(/^(?:[-*] )?\*\*([^*]+?)\*\*/gm)].map((found) => (found[1] ?? '').replace(/\s+/g, ' ').replace(/[.:]$/, ''));
  return [...heads, ...labels];
}

// Marks an inline code span in citation prose. A span is kept whole but URI-encoded between two of these, so a `"` or a
// `.md` inside it starts or ends no citation, and a quoted name holding code reads back as written (#782 N2). A raw one in
// the document is read as U+FFFD first, so only a mark this reader wrote is ever decoded (#835 N4).
const CODE_MARK = '\u0002';

/**
 * The prose citations are read from: fenced blocks dropped; link titles dropped and `<target>` unwrapped; inline code
 * marked and encoded (above) unless the span is just a `.md` path (`` `docs/A.md` "B" `` cites); a raw U+0002 read as
 * U+FFFD; curly double quotes
 * read as straight ones; every run of white space, line breaks included, read as one space.
 */
function citationProse(text: string): string {
  const prose = lf(text).replaceAll(CODE_MARK, '\ufffd').replace(FENCED, '');
  let unwrapped = '';
  let from = 0;
  for (const link of links(prose)) {
    unwrapped += `${prose.slice(from, link.start)}](${link.target})`;
    from = link.end;
  }
  return (unwrapped + prose.slice(from))
    .replace(/`([^`\n]+)`/g, (_span, code: string) => (/^[\w./-]+\.md$/.test(code) ? code : `${CODE_MARK}${encodeURIComponent(code)}${CODE_MARK}`))
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ');
}

/** A quoted name from citation prose as written, its code spans back in backticks. */
function decodeName(name: string): string {
  return name.replace(new RegExp(`${CODE_MARK}([^${CODE_MARK}]*)${CODE_MARK}`, 'g'), (_span, code: string) => `\`${decodeURIComponent(code)}\``);
}

/** What a section name and an anchor are compared as: a `.md` path's backticks dropped, quotes straightened, blanks folded. */
function sectionKey(text: string): string {
  return text.replace(/`([\w./-]+\.md)`/g, '$1').replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
}

/**
 * Sections a markdown file cites by name: a repository `.md` file (bare, in backticks or as a relative link target)
 * followed, after an optional comma or opening parenthesis, by one or more double-quoted names joined by ", " or " and ",
 * as in `AGENTS.md, "Merge gate"` or `TESTING.md ("Clocks", "What CI runs")`. A quoted phrase in that position is always
 * read as a citation. A `.md` name inside a URL is not a repository file and starts no citation.
 *
 * Not read, so not checked (#778 N4): `AGENTS.md section "X"`, `AGENTS.md's "X"`, `AGENTS.md: "X"`, `"X" in AGENTS.md`,
 * single quotes, a citation interrupted by other words (`AGENTS.md laws 2 and 5, "X"`, `the "X" paragraph`),
 * backslash paths (`docs\TESTING.md`), and (#782 N5) a bold file name (`**AGENTS.md**, "X"`) and a file name after a word
 * and a colon (`see:AGENTS.md, "X"`, read as part of a URL). Write citations in the read form so they are checked.
 */
export function citedSections(text: string): { file: string; section: string }[] {
  const prose = citationProse(text);
  const found: { file: string; section: string }[] = [];
  for (const head of prose.matchAll(/(?<![\w./:\\-])([\w./-]+\.md)`?\)?,? \(?(?=")/g)) {
    const quoted = /"([^"]+)"/y;
    const between = /, | and /y;
    quoted.lastIndex = head.index + head[0].length;
    for (let name = quoted.exec(prose); name !== null; name = quoted.exec(prose)) {
      found.push({ file: head[1] ?? '', section: decodeName(name[1] ?? '') });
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
    const key = sectionKey(section);
    const found = anchors(read(path) ?? '').map(sectionKey).some((anchor) => anchor === key || anchor.startsWith(`${key} (`));
    return found ? [] : [`${path}: no heading or bold label "${section}"`];
  });
}

/**
 * The rows marked never re-run candidates, by their stable id. The maintainer's decision on #774 (comment 7793522541)
 * limited re-runs to marked rows; #776 applied it and marked these two **No** (#774 comment 7793663448).
 */
export const NEVER_RERUN_IDS = ['apt-source', 'shard-timeout'] as const;

interface FlakeRow { id: string; signature: string; candidate: string }

/**
 * The known-flake table of ci-triage section 2 as id (the first cell, in backticks), signature and "Re-run candidate" cell,
 * or a message if the section, table or a column is missing. AGENTS.md allows an empty `ci: re-run` commit only for a row
 * marked as a candidate (#774).
 */
export function rerunRows(triage: string): FlakeRow[] | string {
  const section = /^## 2\.[^\n]*\n([\s\S]*?)(?=^## )/m.exec(lf(triage))?.[1];
  if (section === undefined) return 'no section 2';
  const rows = section.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  if (rows[0]?.[0] !== 'Id') return 'no "Id" column first';
  const column = rows[0].indexOf('Re-run candidate');
  if (column < 0) return 'no "Re-run candidate" column';
  return rows.slice(2).map((cells) => ({
    id: /^`([a-z0-9-]+)`$/.exec(cells[0] ?? '')?.[1] ?? '', signature: cells[1] ?? '', candidate: cells[column] ?? '',
  }));
}

/**
 * Rows without an id or with a repeated one, rows not marked **Yes** or **No**, and the rows the maintainer's decision names
 * that are missing or not marked **No**. Keyed on the id, so rewording a row's signature cannot make it a candidate (#778).
 */
export function rerunProblems(triage: string): string[] {
  const rows = rerunRows(triage);
  if (typeof rows === 'string') return [rows];
  if (rows.length === 0) return ['no rows'];
  const ids = rows.map((row) => row.id);
  const noId = rows.filter((row) => row.id === '').map((row) => `no id: ${row.signature}`);
  const twice = ids.filter((id, at) => id !== '' && ids.indexOf(id) !== at).map((id) => `id twice: ${id}`);
  const unmarked = rows.filter((row) => !/^\*\*(?:Yes|No)\*\*/.test(row.candidate)).map((row) => `unmarked: ${row.id || row.signature}`);
  const mustNot = NEVER_RERUN_IDS.flatMap((id) => {
    const row = rows.find((candidate) => candidate.id === id);
    if (row === undefined) return [`missing row: ${id}`];
    return row.candidate.startsWith('**No**') ? [] : [`must not be a candidate: ${id}`];
  });
  return [...noId, ...twice, ...unmarked, ...mustNot];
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

