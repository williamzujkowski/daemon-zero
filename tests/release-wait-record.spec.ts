/**
 * The record of when #688's deferred `SCHEMA_VERSION` bump may land (#786): docs/RELEASE.md and the save-schema-change
 * skill each state once when the #745 release (#783, `c704e22`) first reached Pages, from which deployment, and the
 * earliest time the bump may land. The two must agree, and that time must be exactly 7 days after the first. Reads files only.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const RELEASE_DOC = 'docs/RELEASE.md';
const SKILL = '.claude/skills/save-schema-change/SKILL.md';
const WAIT_MS = 7 * 24 * 60 * 60 * 1000;
const ISO = String.raw`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z`;
const RECORD = new RegExp(String.raw`served(?: it)? at (${ISO}) \(deployment (\d+)\), so the wait lapses no earlier than (${ISO})`, 'g');
// The record must sit in the sentence or two that name the release, so it cannot be read as another release's.
const RELEASE_NAME_WINDOW = 160;
const RELEASE_COMMIT = '`c704e22`';
const ROLLBACK_COMPARE = 'compare/c704e22...';

interface WaitRecord { served: string; deployment: string; earliest: string }

/**
 * Whitespace-collapsed text from a heading line that starts with `heading` up to the next heading of that level or
 * higher. A `#` line inside a fenced block is code, not a heading, so it does not end the section.
 */
function section(text: string, heading: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.startsWith(heading));
  if (start < 0) throw new Error(`no heading starting "${heading}"`);
  const level = /^#+/.exec(heading)?.[0].length ?? 0;
  const rest = lines.slice(start + 1);
  let fenced = false;
  const end = rest.findIndex((line) => {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const marks = /^(#+) /.exec(line)?.[1];
    return !fenced && marks !== undefined && marks.length <= level;
  });
  return [lines[start], ...(end < 0 ? rest : rest.slice(0, end))].join(' ').replace(/\s+/g, ' ');
}

/** The fenced rollback check (the one that compares deployments with the release commit), or why there is not exactly one. */
function rollbackCheck(text: string): { command: string; since: string } | string {
  const blocks = [...text.matchAll(/```bash (.*?) ```/g)].map((found) => found[1] ?? '').filter((block) => block.includes(ROLLBACK_COMPARE));
  if (blocks.length !== 1) return `expected one rollback check comparing with ${ROLLBACK_COMPARE}, found ${String(blocks.length)}`;
  const command = blocks[0] ?? '';
  const since = new RegExp(String.raw`select\(\.created_at >= "(${ISO})"\)`).exec(command)?.[1];
  return since === undefined ? 'the rollback check does not select deployments by a start time' : { command, since };
}

/** The one wait record in `text`, or a description of why there is not exactly one well-formed record. */
function waitRecord(text: string): WaitRecord | string {
  const matches = [...text.matchAll(RECORD)];
  if (matches.length !== 1) return `expected one wait record, found ${String(matches.length)}`;
  const [match] = matches;
  const [, served = '', deployment = '', earliest = ''] = match ?? [];
  for (const stamp of [served, earliest]) {
    const parsed = new Date(stamp);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString() !== stamp.replace('Z', '.000Z')) return `${stamp} is not a real UTC time`;
  }
  const before = text.slice(Math.max(0, (match?.index ?? 0) - RELEASE_NAME_WINDOW), match?.index ?? 0);
  if (!before.includes(RELEASE_COMMIT)) return `the record does not follow ${RELEASE_COMMIT} closely enough to name it`;
  return { served, deployment, earliest };
}

const lapsesAfterSevenDays = (record: WaitRecord): boolean => Date.parse(record.earliest) - Date.parse(record.served) === WAIT_MS;

const releaseSection = section(readFileSync(RELEASE_DOC, 'utf8'), '### Saves from a newer build (#736)');
const skillSection = section(readFileSync(SKILL, 'utf8'), '## 1. Check the release rules');
const releaseRecord = waitRecord(releaseSection);
const skillRecord = waitRecord(skillSection);

describe('#688 wait record (#786)', () => {
  it('RELEASE.md and the save-schema-change skill each state the record once, after the release commit', () => {
    expect(releaseRecord).toBeTypeOf('object');
    expect(skillRecord).toBeTypeOf('object');
  });

  it('both state the same first-served time, deployment id and earliest bump time', () => {
    expect(skillRecord).toEqual(releaseRecord);
  });

  it('the earliest bump time is exactly 7 days after the first-served time', () => {
    for (const record of [releaseRecord, skillRecord]) {
      if (typeof record === 'string') throw new Error(record);
      expect(lapsesAfterSevenDays(record), `${record.served} + 7 days = ${record.earliest}`).toBe(true);
    }
  });

  it('both give the same rollback check, and it starts no later than the first-served time', () => {
    const [inRelease, inSkill] = [rollbackCheck(releaseSection), rollbackCheck(skillSection)];
    if (typeof inRelease === 'string') throw new Error(`${RELEASE_DOC}: ${inRelease}`);
    if (typeof inSkill === 'string') throw new Error(`${SKILL}: ${inSkill}`);
    expect(inSkill.command).toBe(inRelease.command);
    if (typeof releaseRecord === 'string') throw new Error(releaseRecord);
    expect(Date.parse(inRelease.since), `${inRelease.since} <= ${releaseRecord.served}`).toBeLessThanOrEqual(Date.parse(releaseRecord.served));
  });
});

describe('the wait-record reader catches the mistakes it guards against', () => {
  const stated = (served: string, earliest: string, id = '8626054792'): string =>
    `#783 (${RELEASE_COMMIT}) was first served at ${served} (deployment ${id}), so the wait lapses no earlier than ${earliest}.`;

  it('reads a well-formed record', () => {
    expect(waitRecord(stated('2026-12-17T08:20:52Z', '2026-12-24T08:20:52Z')))
      .toEqual({ served: '2026-12-17T08:20:52Z', deployment: '8626054792', earliest: '2026-12-24T08:20:52Z' });
  });

  it.each([
    ['a missing record', 'The wait lapses a week after the release.', /found 0/],
    ['a second record', stated('2026-12-17T08:20:52Z', '2026-12-24T08:20:52Z') + ' ' + stated('2026-12-17T08:20:52Z', '2026-12-25T08:20:52Z'), /found 2/],
    ['an impossible time', stated('2026-12-17T08:20:52Z', '2026-12-32T08:20:52Z'), /not a real UTC time/],
    ['a record far from the release commit', `${RELEASE_COMMIT} ${'x'.repeat(RELEASE_NAME_WINDOW)} served at 2026-12-17T08:20:52Z (deployment 1), so the wait lapses no earlier than 2026-12-24T08:20:52Z`, /does not follow/],
  ])('refuses %s', (_label, text, problem) => {
    expect(waitRecord(text)).toMatch(problem);
  });

  it('tells 7 days from 6 days, and from 7 days and a second', () => {
    const read = (earliest: string): boolean => {
      const record = waitRecord(stated('2026-12-17T08:20:52Z', earliest));
      if (typeof record === 'string') throw new Error(record);
      return lapsesAfterSevenDays(record);
    };
    expect([read('2026-12-24T08:20:52Z'), read('2026-12-23T08:20:52Z'), read('2026-12-24T08:20:53Z')]).toEqual([true, false, false]);
  });

  it('keeps a section to its own heading level, and reads past a # line in a fenced block', () => {
    const text = '## A\none\n### B\ntwo\n  ```bash\n# comment\n  ```\n## C\nthree';
    expect([section(text, '## A'), section(text, '### B')]).toEqual(['## A one ### B two ```bash # comment ```', '### B two ```bash # comment ```']);
    expect(() => section(text, '## D')).toThrow(/no heading/);
  });

  it('reads the rollback check and its start, and refuses a missing, doubled or unbounded one', () => {
    const block = (since: string): string => `\`\`\`bash gh api x --jq 'select(.created_at >= "${since}")' | gh api ${ROLLBACK_COMPARE}$sha \`\`\``;
    expect(rollbackCheck(`text ${block('2026-12-17T08:08:08Z')} text`)).toMatchObject({ since: '2026-12-17T08:08:08Z' });
    expect(rollbackCheck('```bash make pages-deployment ```')).toMatch(/found 0/);
    expect(rollbackCheck(`${block('2026-12-17T08:08:08Z')} ${block('2026-12-18T08:08:08Z')}`)).toMatch(/found 2/);
    expect(rollbackCheck(`\`\`\`bash gh api ${ROLLBACK_COMPARE}$sha \`\`\``)).toMatch(/start time/);
  });
});
