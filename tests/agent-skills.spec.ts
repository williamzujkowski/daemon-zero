/**
 * The agent runbooks (#761) stay findable and current: every `.claude/skills/<name>/SKILL.md` carries the frontmatter a
 * harness needs to load it, AGENTS.md's "Skills and runbooks" list names exactly the skills that exist, every repository
 * path the runbooks, docs/AGENT-WORKFLOW.md and the agent entry files name (and every `.claude/` path the other docs name)
 * still exists, every section they cite in the read form (`AGENTS.md, "Merge gate"`; the forms not read are listed at
 * `citedSections` in tests/agent-docs-helpers.ts) is a heading or bold label of the cited file, every `make` target they
 * name is in the Makefile, and the rule wording the maintainer approved on #774 stays (#774, #778). Reads files only.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  frontmatterProblem, lf, listedSkills, listProblems, makefileTargets, makeTargets, namedPaths, rerunProblems, sectionProblems,
} from './agent-docs-helpers';

const SKILLS_DIR = '.claude/skills';
const WORKFLOW_DOC = 'docs/AGENT-WORKFLOW.md';
// The files each harness loads first; every path they name is checked.
const ENTRY_DOCS = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
// Other docs that point agents at the runbooks; only their `.claude/` paths are checked, since their other paths are history.
const POINTING_DOCS = ['docs/TESTING.md', 'docs/RELEASE.md'];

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

  it('checks the paths of every root markdown file that imports AGENTS.md, and AGENTS.md says which do (#778)', () => {
    const importers = readdirSync('.').filter((name) => name.endsWith('.md'))
      .filter((name) => /^@(?:\.\/)?AGENTS\.md$/m.test(lf(readFileSync(name, 'utf8'))));
    expect(importers.length).toBeGreaterThan(1);
    expect(ENTRY_DOCS.slice().sort()).toEqual(['AGENTS.md', ...importers].sort());
    const intro = lf(readFileSync('AGENTS.md', 'utf8')).split('\n').slice(0, 4).join(' ');
    for (const name of importers) expect(intro, `AGENTS.md's opening names ${name} as an importer`).toContain(`\`${name}\``);
  });

  it('AGENTS.md keeps the merge-gate refresh narrowed to the next PR, as the maintainer approved on #774', () => {
    // #774 comment 7793522541: refresh the next PR in the coordinated set when it is up, not every open PR at once.
    expect(readFileSync('AGENTS.md', 'utf8').replace(/\s+/g, ' ')).toContain(
      'refresh the next PR in the coordinated set of agent PRs from the target when it is up to merge, not every open PR at once');
  });

  it.each([...skillDirs.map(skillFile), WORKFLOW_DOC])('every make target %s names is in the Makefile', (file) => {
    const defined = makefileTargets(readFileSync('Makefile', 'utf8'));
    expect(makeTargets(readFileSync(file, 'utf8')).filter((target) => !defined.has(target))).toEqual([]);
  });
});

/* eslint-enable security/detect-non-literal-fs-filename */
