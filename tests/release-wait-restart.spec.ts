/**
 * The restart rule for #688's 7-day wait (#786, design spec revision 2, comment 7881874365): docs/RELEASE.md and the
 * save-schema-change skill state, word for word, when a rollback that dropped #783's fix restarts the wait, how a
 * `no (src/app/storage.ts)` line is classified, what still goes to the maintainer, and the same paste-safe `served` and
 * `fixkept` lookups. Reads files only; retire or revise it with tests/release-wait-record.spec.ts when #688 lands.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUARDS, RELEASE_COMMIT, RELEASE_DOC, SKILL, fencedCommand, lapsesAfterSevenDays, must, section, waitRecord } from './release-wait-helpers';

const [SAVE_SLOT, SLOT_MARKER] = GUARDS[0] ?? ['', ''];
const RESTART_RULE = "A rollback that dropped #783's fix restarts the wait: a deployment that reached `success` drops the fix if its line"
  + ` ends in \`behind\`, \`diverged\` or \`no (${SAVE_SLOT})\`, and the 7 days count again from the earliest first \`success\` among`
  + ' deployments created after the last such drop whose lines pass (maintainer decision on #786, comment 7881502339).';
const CLASSIFY_RULE = 'The check prints only the last missing marker, so a line ending in `no (src/app/storage.ts)` is also a drop of'
  + " #783's fix when `fixkept` prints `fix dropped` for its commit.";
const MAINTAINER_FALLBACK = 'Every other failure (`no (src/app/storage.ts)` with the fix kept, a failing deployment that never reached'
  + ' `success`, an error, or a missing line) still goes to the maintainer, who decides whether the wait starts again';
const PINNED = { RESTART_RULE, CLASSIFY_RULE, MAINTAINER_FALLBACK };
// RELEASE.md only: the never-roll-back bullet points at the rule.
const BULLET_POINTER = "If a rollback drops it anyway before #688's bump, the wait restarts (below).";
const LOOKUP_ID = 'fixkept()';
// Every part that gives the two lookups their meaning; the `fixkept` file and marker are the rollback check's saveSlot guard.
const LOOKUP_PARTS = [
  'served() {',
  'gh api "$repo/deployments/$1" --jq',
  'deployments/$1/statuses?per_page=100',
  'select(.state == "success")',
  'min_by(.created_at) | .created_at // "never served"',
  'fixkept() {',
  `contents/${SAVE_SLOT}?ref=$1`,
  `*'${SLOT_MARKER}'*) echo "$1 fix kept"`,
  '*) echo "$1 fix dropped"',
  `*'(HTTP 404)'*) echo "$1 fix dropped (no ${SAVE_SLOT})"`,
  '*) echo "$1 error: $body"',
];
// Pasting the block must only set `repo` and define the functions: no positional default and no assignment of an id.
const NOT_PASTE_SAFE = ['${1:', 'id='];

const occurrences = (text: string, part: string): number => text.split(part).length - 1;

/** The one lookup block in `text`, or why there is not exactly one complete, paste-safe block tied to the saveSlot guard. */
function lookupBlock(text: string, file: string): string {
  const found = fencedCommand(text, file, 'lookup block', LOOKUP_ID, LOOKUP_PARTS);
  if (typeof found === 'string') return `problem: ${found}`;
  const unsafe = NOT_PASTE_SAFE.filter((part) => found.command.includes(part));
  if (unsafe.length > 0) return `problem: ${file}: the lookup block is not paste-safe: ${unsafe.join(' | ')}`;
  const marker = /\*'([^']*)'\*\) echo "\$1 fix kept"/.exec(found.command)?.[1];
  return marker === SLOT_MARKER ? found.command : `problem: ${file}: fixkept looks for "${String(marker)}", not "${SLOT_MARKER}"`;
}

/** Everything wrong with the restart rule across the two sections; empty when both state it as approved. */
function restartProblems(release: string, skill: string): string[] {
  const problems = Object.entries(PINNED).flatMap(([name, pinned]) =>
    [[RELEASE_DOC, release], [SKILL, skill]].flatMap(([file = '', text = '']) => {
      const count = occurrences(text, pinned);
      return count === 1 ? [] : [`${file}: ${name} found ${String(count)} times`];
    }));
  const [inRelease, inSkill] = [lookupBlock(release, RELEASE_DOC), lookupBlock(skill, SKILL)];
  problems.push(...[inRelease, inSkill].filter((block) => block.startsWith('problem: ')));
  if (inRelease !== inSkill) problems.push('the lookup blocks differ');
  return problems;
}

/** `text` with `from` replaced by `to` inside its lookup block only, so prose with the same words stays as it is. */
function inBlock(text: string, from: string, to: string): string {
  const block = /```bash [^`]*fixkept\(\)[^`]* ```/.exec(text)?.[0] ?? '';
  if (!block.includes(from)) throw new Error(`the lookup block has no "${from}"`);
  return text.replace(block, block.replace(from, to));
}

function replaced(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`no "${from}" to mutate`);
  return text.replace(from, to);
}

const releaseSection = section(readFileSync('docs/RELEASE.md', 'utf8'), '### Saves from a newer build (#736)', RELEASE_DOC);
const skillSection = section(readFileSync('.claude/skills/save-schema-change/SKILL.md', 'utf8'), '## 1. Check the release rules', SKILL);

describe('#688 wait restart after a rollback that dropped #783 (#786)', () => {
  it('both sections state the restart rule, the classification, the maintainer fallback and the same lookups once', () => {
    expect(restartProblems(releaseSection, skillSection)).toEqual([]);
  });

  it('RELEASE.md points from the never-roll-back bullet to the rule', () => {
    expect(occurrences(releaseSection, BULLET_POINTER)).toBe(1);
  });

  it('the pinned list and the lookup name the rollback check\'s saveSlot guard', () => {
    expect([SAVE_SLOT, SLOT_MARKER]).toEqual(['src/app/saveSlot.ts', 'throw new SaveYieldedError']);
  });
});

describe('the restart pins catch the mistakes they guard against', () => {
  const red = (release: string, skill = skillSection): string => restartProblems(release, skill).join('\n');
  const both = (from: string, to: string): string => red(inBlock(releaseSection, from, to), inBlock(skillSection, from, to));

  it.each([
    ['(m1) the rule removed from one file', RESTART_RULE, '', /RESTART_RULE found 0/],
    ['(m2) "created after" changed to "after"', 'deployments created after the last', 'deployments after the last', /RESTART_RULE found 0/],
    ['(m3) revision 1\'s "first later deployment" clause', 'among deployments created after the last such drop whose lines pass',
      'of the first later deployment whose line passes', /RESTART_RULE found 0/],
    ['(m4) `no (src/app/saveSlot.ts)` dropped from the list', '`behind`, `diverged` or `no (src/app/saveSlot.ts)`', '`behind` or `diverged`',
      /RESTART_RULE found 0/],
    ['the rule stated twice', RESTART_RULE, `${RESTART_RULE} ${RESTART_RULE}`, /RESTART_RULE found 2/],
  ])('A1: refuses %s', (_label, from, to, problem) => {
    expect(red(replaced(releaseSection, from, to))).toMatch(problem);
  });

  it.each(LOOKUP_PARTS)('A2: refuses a lookup block without %s in one file', (part) => {
    // Without `fixkept() {` the block no longer has the id it is found by.
    expect(red(inBlock(releaseSection, part, ''))).toContain(part === 'fixkept() {' ? 'lookup block with fixkept(), found 0' : `lacks ${part}`);
  });

  it.each([
    ['"success" changed to "inactive"', '"success"', '"inactive"'],
    ['min_by changed to max_by', 'min_by', 'max_by'],
    ['the 404 branch removed', `*'(HTTP 404)'*) echo "$1 fix dropped (no ${SAVE_SLOT})" ;; `, ''],
    ['the error branch removed', '*) echo "$1 error: $body" ;; ', ''],
    ['SaveYieldedError changed to SaveVersionError', 'SaveYieldedError', 'SaveVersionError'],
  ])('A2: refuses %s, in one file or in both', (_label, from, to) => {
    expect(red(inBlock(releaseSection, from, to))).toMatch(/lacks/);
    expect(both(from, to)).toMatch(/lacks/);
  });

  it('A2: refuses a fixkept marker that is not the saveSlot guard, and blocks that differ', () => {
    const kept = `*'${SLOT_MARKER}'*) echo "$1 fix kept"`;
    const drifted = (text: string): string => replaced(text, kept, `*'Saved'*) echo "$1 fix kept" ;; ${kept}`);
    expect(red(drifted(releaseSection), drifted(skillSection))).toMatch(/fixkept looks for "Saved"/);
    expect(red(inBlock(releaseSection, 'served() {', 'served() { :;'))).toMatch(/the lookup blocks differ/);
    expect(red(releaseSection, inBlock(skillSection, 'fixkept() {', 'kept() {'))).toMatch(/SKILL.md: expected one lookup block with fixkept\(\), found 0/);
  });

  it('A2b: refuses revision 1\'s `id=${1:?deployment id}` line, even in both files', () => {
    expect(both('served() {', 'id=${1:?deployment id} served() {')).toMatch(/not paste-safe: \$\{1: \| id=/);
  });

  it.each([
    ['A3: `fixkept` prints `fix kept` in the classification', 'when `fixkept` prints `fix dropped` for its commit',
      'when `fixkept` prints `fix kept` for its commit', /CLASSIFY_RULE found 0/],
    ['A3: the "with the fix kept" case dropped from the fallback', '(`no (src/app/storage.ts)` with the fix kept, a failing', '(a failing',
      /MAINTAINER_FALLBACK found 0/],
    ['the fallback removed from one file', MAINTAINER_FALLBACK, '', /MAINTAINER_FALLBACK found 0/],
  ])('%s', (_label, from, to, problem) => {
    expect(red(releaseSection, replaced(skillSection, from, to))).toMatch(problem);
  });

  it('A4: a restart record in the same sentence form is read and passes the 7-day check; "served it again at" is refused', () => {
    const restart = (served: string): string => `#783 (${RELEASE_COMMIT}) dropped; after the rollback, Pages first ${served}`
      + ' 2027-01-02T03:04:05Z (deployment 123), so the wait lapses no earlier than 2027-01-09T03:04:05Z.';
    const record = must(waitRecord(restart('served it at'), 'f'));
    expect(record).toEqual({ served: '2027-01-02T03:04:05Z', deployment: '123', earliest: '2027-01-09T03:04:05Z' });
    expect(lapsesAfterSevenDays(record)).toBe(true);
    expect(waitRecord(restart('served it again at'), 'f')).toMatch(/found 0/);
  });
});
