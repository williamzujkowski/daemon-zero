/**
 * The record of when #688's deferred `SCHEMA_VERSION` bump may land (#786): docs/RELEASE.md and the save-schema-change
 * skill each state once when the #745 release (#783, `c704e22`) first reached Pages, from which deployment, and the
 * earliest time the bump may land (exactly 7 days later), and give the same rollback check and the same listing of
 * commits that touched the save files (#842, #844) to run first. Reads files only.
 * The stray-date rule fails on any new dated note in those sections; retire or revise this spec when #688 lands.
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
// The replaced wait after #746, kept as history in both sections; each may be stated once, and no other date at all.
const HISTORY_746 = ['2026-12-16T04:46Z', '2026-12-23T04:46Z'];
// A month name, in full or abbreviated (with or without a full stop), that cannot run on into a longer word.
const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?![a-z])\.?`;
// A day of the month, as a number or an ordinal ("23rd", #844).
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
// A date with an optional time to the minute or second, or a day and a month in words either way round.
const DATES = [
  /\b\d{4}-\d{2}-\d{2}(?:T\d\d:\d\d:\d\dZ|T\d\d:\d\dZ)?/g,
  new RegExp(String.raw`\b${DAY}(?: of)? ${MONTH}`, 'g'),
  new RegExp(String.raw`\b${MONTH} ${DAY}\b`, 'g'),
];
/**
 * Code each deployed commit must still hold, so a revert on `main` (RELEASE.md's rollback method) is caught although
 * the deployed commit stays a descendant of `c704e22`: #783's refusal to write over a foreign save, and #746's hold of a
 * newer save. The spec also checks that today's files still contain each marker.
 */
const GUARDS: readonly (readonly [path: string, marker: string])[] = [
  ['src/app/saveSlot.ts', 'throw new SaveYieldedError'],
  ['src/app/storage.ts', 'instanceof SaveVersionError'],
];
/**
 * The parts that give the rollback check its meaning: every page, only Pages deployments, ancestry, and each guard at
 * that commit, where a missing marker must leave `kept` as `no (...)` up to the printed line.
 */
const COMMAND_PARTS = [
  `gh api --paginate "$repo/deployments?environment=github-pages&per_page=100"`,
  `gh api "$repo/${ROLLBACK_COMPARE}$sha" --jq '.status'`,
  `kept=yes for guard in ${GUARDS.map(([path, marker]) => `'${path}:${marker}'`).join(' ')}; do`,
  `gh api -H 'Accept: application/vnd.github.raw+json' "$repo/contents/\${guard%%:*}?ref=$sha" | grep -qF "\${guard#*:}" ||` +
    ` kept="no (\${guard%%:*})" done printf '%s %s %s %s\\n' "$id" "\${sha:0:7}" "$status" "$kept"`,
];
// The pass rule with its closing full stop, then at once the sentence that stops the bump, so no ending can be added.
const PASS_RULE = 'Every line must end in `ahead yes` or `identical yes`. Anything else stops the bump';
/**
 * The listing of commits on `main` that touched a save file since `c704e22` (#842, #844): each file's whole history on
 * every page, bounded by ancestry rather than by date, dropping only commits `c704e22` holds, so an error is printed.
 */
const LISTING_ID = 'commits?sha=main&path=';
// The save files it covers: the two guard files and the native storage adapter the #786 assumptions rest on (#844).
const LISTED_FILES = [...GUARDS.map(([path]) => path), 'src/app/platform.ts'];
const LISTING_PROJECTION = String.raw`--jq '.[] | "\(.sha) \(.commit.message | split("\n")[0])"' | while read -r sha subject; do`;
const LISTING_PARTS = [
  `for path in ${LISTED_FILES.join(' ')}; do`,
  `gh api --paginate "$repo/${LISTING_ID}$path&per_page=100"`,
  // From the projection through the loop as one part, so nothing can narrow the list in between (#844).
  `${LISTING_PROJECTION} status=$(gh api "$repo/${ROLLBACK_COMPARE}$sha" --jq '.status')` +
    ` case $status in behind | identical) ;; *) printf '%s %s %s %s\\n' "$path" "\${sha:0:7}" "$status" "$subject" ;; esac done`,
];
const quoted = (paths: readonly string[]): string => paths.map((path) => `\`${path}\``).join(', ').replace(/, (?=[^,]*$)/, ' and ');
const LISTING_SCOPE = `It covers only ${quoted(LISTED_FILES)}. An edit to any other file falls outside this check`;
const LISTING_RULE = 'Whoever lands #688 lists each line in the #688 PR. A commit not already reviewed as preserving the guards goes to the maintainer';

interface WaitRecord { served: string; deployment: string; earliest: string }
interface RollbackCheck { command: string; since: string }

/**
 * Code a reader sees as written (#844). A fence: three or more backticks (with no backtick after them on the line) or
 * tildes, up to a line of at least as many of the same character, or the end of the file. An indented block: lines
 * indented four spaces or a tab, after a blank line or at the start. An inline span: a whole run of backticks up to
 * the next run of the same length within the paragraph. Each part is anchored, so the scan stays linear. A limit: indent
 * is counted from the margin, so a list item's indented paragraph reads as code, which keeps its comments visible.
 */
const FENCE = String.raw`^ {0,3}((\`|~)\2{2,})(?:(?<=\`)[^\`\n]*|(?<=~).*)$(?:[\s\S]*?\n {0,3}\1\2*[ \t]*$|[\s\S]*)`;
const INDENTED = String.raw`(?:(?<![\s\S])|(?<=\n[ \t]*\n))(?: {4}|\t).*(?:\n(?: {4}|\t|[ \t]*$).*)*`;
const SPAN = String.raw`(?<!\`)(\`+)(?!\`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!\`)\3(?!\`)`;
// An HTML comment, closed or running to the end of the file.
const COMMENT = String.raw`<!--[\s\S]*?(?:-->|(?![\s\S]))`;
const CODE_OR_COMMENT = new RegExp([FENCE, INDENTED, SPAN, COMMENT].join('|'), 'gm');

/**
 * The text a reader sees: HTML comments are not rendered, so they cannot hold the record. `<!--` or `-->` inside code
 * is shown as code, so code is kept as it is. A comment that starts first hides any code inside it.
 */
const visible = (text: string): string => text.replace(CODE_OR_COMMENT, (found) => (found.startsWith('<!--') ? '' : found));

/** The fence open after `line`: it opens on a run of backticks or tildes and closes on a run at least as long of the same. */
function fenceAfter(open: string, line: string): string {
  const run = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
  if (run === undefined) return open;
  if (open === '') return run;
  return run.startsWith(open) ? '' : open;
}

/**
 * Whitespace-collapsed visible text from a heading line that starts with `heading` up to the next heading of that level or
 * higher. A `#` line inside a fenced block (backticks or tildes) is code, not a heading, so it does not end the section.
 */
function section(text: string, heading: string, file: string): string {
  const lines = visible(text).replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.startsWith(heading));
  if (start < 0) throw new Error(`${file}: no heading starting "${heading}"`);
  const level = /^#+/.exec(heading)?.[0].length ?? 0;
  const rest = lines.slice(start + 1);
  let fence = '';
  const end = rest.findIndex((line) => {
    fence = fenceAfter(fence, line);
    const marks = /^(#+) /.exec(line)?.[1];
    return fence === '' && marks !== undefined && marks.length <= level;
  });
  return [lines[start], ...(end < 0 ? rest : rest.slice(0, end))].join(' ').replace(/\s+/g, ' ');
}

/** The one wait record in `text`, or a description, naming `file`, of why there is not exactly one well-formed record. */
function waitRecord(text: string, file: string): WaitRecord | string {
  const matches = [...text.matchAll(RECORD)];
  if (matches.length !== 1) return `${file}: expected one wait record, found ${String(matches.length)}`;
  const [match] = matches;
  const [, served = '', deployment = '', earliest = ''] = match ?? [];
  for (const stamp of [served, earliest]) {
    const parsed = new Date(stamp);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString() !== stamp.replace('Z', '.000Z')) return `${file}: ${stamp} is not a real UTC time`;
  }
  const before = text.slice(Math.max(0, (match?.index ?? 0) - RELEASE_NAME_WINDOW), match?.index ?? 0);
  if (!before.includes(RELEASE_COMMIT)) return `${file}: the record does not follow ${RELEASE_COMMIT} closely enough to name it`;
  return { served, deployment, earliest };
}

const lapsesAfterSevenDays = (record: WaitRecord): boolean => Date.parse(record.earliest) - Date.parse(record.served) === WAIT_MS;

/**
 * The one fenced bash block in `text` that contains `id` (and none of `unlike`) and holds every one of `parts`, or why
 * not. `what` names the block in the message.
 */
function fencedCommand(text: string, file: string, what: string, id: string, parts: readonly string[], unlike = ''): { command: string } | string {
  const blocks = [...text.matchAll(/```bash (.*?) ```/g)]
    .map((found) => found[1] ?? '')
    .filter((block) => block.includes(id) && (unlike === '' || !block.includes(unlike)));
  if (blocks.length !== 1) return `${file}: expected one ${what} with ${id}, found ${String(blocks.length)}`;
  const command = blocks[0] ?? '';
  const missing = parts.filter((part) => !command.includes(part));
  return missing.length > 0 ? `${file}: the ${what} lacks ${missing.join(' | ')}` : { command };
}

/** The fenced rollback check (the one that compares deployments with the release commit), or why there is not exactly one. */
function rollbackCheck(text: string, file: string): RollbackCheck | string {
  const found = fencedCommand(text, file, 'rollback check', ROLLBACK_COMPARE, COMMAND_PARTS, LISTING_ID);
  if (typeof found === 'string') return found;
  const { command } = found;
  const since = new RegExp(String.raw`select\(\.created_at >= "(${ISO})"\)`).exec(command)?.[1];
  return since === undefined ? `${file}: the rollback check does not select deployments by a start time` : { command, since };
}

/** The fenced listing of guard-file commits since the release commit, or why there is not exactly one complete one. */
function guardFileListing(text: string, file: string): string {
  const found = fencedCommand(text, file, 'guard-file listing', LISTING_ID, LISTING_PARTS);
  return typeof found === 'string' ? `problem: ${found}` : found.command;
}

/** Dates in `text` other than the record's, the rollback start and the #746 history (each of those stated once). */
function strayDates(text: string, known: readonly string[], file: string): string[] {
  const found = DATES.flatMap((pattern) => text.match(pattern) ?? []);
  const stray = found.filter((date) => !known.includes(date) && !HISTORY_746.includes(date));
  const repeated = HISTORY_746.filter((date) => found.filter((each) => each === date).length > 1);
  return [...stray, ...repeated.map((date) => `${date} (stated twice)`)].map((problem) => `${file}: ${problem}`);
}

function must<T>(value: T | string): T {
  if (typeof value === 'string') throw new Error(value);
  return value;
}

const sections = [
  [RELEASE_DOC, section(readFileSync(RELEASE_DOC, 'utf8'), '### Saves from a newer build (#736)', RELEASE_DOC)],
  [SKILL, section(readFileSync(SKILL, 'utf8'), '## 1. Check the release rules', SKILL)],
] as const;
const [[, releaseSection], [, skillSection]] = sections;

describe('#688 wait record (#786)', () => {
  it.each(sections)('%s states the record once, after the release commit', (file, text) => {
    expect(waitRecord(text, file)).toBeTypeOf('object');
  });

  it('both state the same first-served time, deployment id and earliest bump time', () => {
    expect(must(waitRecord(skillSection, SKILL))).toEqual(must(waitRecord(releaseSection, RELEASE_DOC)));
  });

  it.each(sections)('%s: the earliest bump time is exactly 7 days after the first-served time', (file, text) => {
    const record = must(waitRecord(text, file));
    expect(lapsesAfterSevenDays(record), `${file}: ${record.served} + 7 days = ${record.earliest}`).toBe(true);
  });

  it('both give the same full rollback check, starting no later than the first-served time', () => {
    const [inRelease, inSkill] = [must(rollbackCheck(releaseSection, RELEASE_DOC)), must(rollbackCheck(skillSection, SKILL))];
    expect(inSkill.command).toBe(inRelease.command);
    const { served } = must(waitRecord(releaseSection, RELEASE_DOC));
    expect(Date.parse(inRelease.since), `${inRelease.since} <= ${served}`).toBeLessThanOrEqual(Date.parse(served));
  });

  it.each(sections)('%s states the pass condition, ending there, and that anything else stops the bump', (file, text) => {
    expect(text, file).toContain(PASS_RULE);
  });

  it('both give the same full guard-file listing (#842)', () => {
    const [inRelease, inSkill] = [guardFileListing(releaseSection, RELEASE_DOC), guardFileListing(skillSection, SKILL)];
    expect(inRelease).not.toMatch(/^problem: /);
    expect(inSkill).toBe(inRelease);
  });

  it.each(sections)('%s says the #688 PR lists each guard-file commit, and who decides', (file, text) => {
    expect(text, file).toContain(LISTING_RULE);
  });

  it.each(sections)('%s says which save files the listing covers, and that other files fall outside it (#844)', (file, text) => {
    expect(text, file).toContain(LISTING_SCOPE);
  });

  it.each(sections)('%s states no other date in the section', (file, text) => {
    const { served, earliest } = must(waitRecord(text, file));
    expect(strayDates(text, [served, earliest, must(rollbackCheck(text, file)).since], file)).toEqual([]);
  });

  it.each(GUARDS)('today\'s %s still holds the marker the rollback check looks for', (path, marker) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path from GUARDS above
    expect(readFileSync(path, 'utf8'), `${path} no longer contains "${marker}"; update the check in both files`).toContain(marker);
  });
});

describe('the wait-record reader catches the mistakes it guards against', () => {
  const stated = (served: string, earliest: string, id = '8626054792'): string =>
    `#783 (${RELEASE_COMMIT}) was first served at ${served} (deployment ${id}), so the wait lapses no earlier than ${earliest}.`;
  const command = (since: string, parts = COMMAND_PARTS): string =>
    `\`\`\`bash ${parts.join(' ')} --jq 'select(.created_at >= "${since}")' gh api ${ROLLBACK_COMPARE}$sha \`\`\``;
  const listing = (parts = LISTING_PARTS): string => `\`\`\`bash ${LISTING_ID} ${parts.join(' ')} \`\`\``;

  it('reads a well-formed record', () => {
    expect(waitRecord(stated('2026-12-17T08:20:52Z', '2026-12-24T08:20:52Z'), 'f'))
      .toEqual({ served: '2026-12-17T08:20:52Z', deployment: '8626054792', earliest: '2026-12-24T08:20:52Z' });
  });

  it.each([
    ['a missing record', 'The wait lapses a week after the release.', /^f: .*found 0/],
    ['a second record', stated('2026-12-17T08:20:52Z', '2026-12-24T08:20:52Z') + ' ' + stated('2026-12-17T08:20:52Z', '2026-12-25T08:20:52Z'), /^f: .*found 2/],
    ['an impossible day', stated('2026-12-17T08:20:52Z', '2026-12-32T08:20:52Z'), /^f: .*not a real UTC time/],
    ['a day that rolls over to the next month', stated('2026-02-30T08:20:52Z', '2026-03-09T08:20:52Z'), /^f: .*not a real UTC time/],
    ['a record 300 characters after the release commit', `${RELEASE_COMMIT} ${'x'.repeat(300)} served at 2026-12-17T08:20:52Z (deployment 1), so the wait lapses no earlier than 2026-12-24T08:20:52Z`, /^f: .*does not follow/],
  ])('refuses %s', (_label, text, problem) => {
    expect(waitRecord(text, 'f')).toMatch(problem);
  });

  it('does not read a record a reader cannot see', () => {
    const hidden = `## S\n<!-- ${stated('2026-12-17T08:20:52Z', '2026-12-24T08:20:52Z')} -->\nIt lapses from 2026-12-23.`;
    expect(waitRecord(section(hidden, '## S', 'f'), 'f')).toMatch(/found 0/);
    expect(waitRecord(section(`## S\n<!-- ${stated('2026-12-17T08:20:52Z', '2026-12-24T08:20:52Z')}`, '## S', 'f'), 'f')).toMatch(/found 0/);
    expect(section('## S\n<!-- `x` 2026-12-20 -->', '## S', 'f')).toBe('## S ');
  });

  it('reads text between comment markers shown as code, which a reader sees', () => {
    expect(strayDates(section('## S\nUse `<!--` it lapses 2026-12-20 then `-->`.', '## S', 'f'), [], 'f')).toEqual(['f: 2026-12-20']);
    expect(strayDates(section('## S\n``<!--`` 2026-12-21 ``-->``', '## S', 'f'), [], 'f')).toEqual(['f: 2026-12-21']);
    expect(strayDates(section('## S\n```html\n<!-- 2026-12-22 -->\n```', '## S', 'f'), [], 'f')).toEqual(['f: 2026-12-22']);
    expect(section('## S\na ` b <!-- 2026-12-23 --> c', '## S', 'f')).toBe('## S a ` b c');
  });

  it.each([
    ['a stray tick does not pair across a blank line', 'a ` stray\n\nUse `<!--` it lapses on 2026-12-20 then `-->` here.', ['f: 2026-12-20']],
    ['a comment after a stray tick and a blank line is hidden', 'a ` stray\n\n<!-- 2026-12-21 -->', []],
    ['a tilde fence is code', '~~~\n<!-- 2026-12-22 -->\n~~~', ['f: 2026-12-22']],
    ['a shorter fence does not close a longer one', '````md\n```\n<!-- 2026-12-23 -->\n````', ['f: 2026-12-23']],
    ['an indented block after a blank line is code', 'text\n\n    <!-- 2026-12-24 -->\n', ['f: 2026-12-24']],
    ['an indented line that continues a paragraph is not code', 'text\n    <!-- 2026-12-25 -->', []],
    ['a fence holding a blank line is code', '```bash\none\n\n<!-- 2026-12-26 -->\n```', ['f: 2026-12-26']],
    ['a fence inside a comment stays hidden', '<!--\n```\n2026-12-27\n```\n-->', []],
  ])('reads code blocks and paragraphs as Markdown does: %s (#844)', (_label, body, expected) => {
    expect(strayDates(section(`## S\n${body}`, '## S', 'f'), [], 'f')).toEqual(expected);
  });

  it('strips comments in time linear in a long run of backticks (#844)', () => {
    // The old reader took about 4 s on 2000 unclosed backticks, eightfold more per doubling; a linear one about 1 ms.
    const started = performance.now();
    expect(section(`## S\nx ${'`'.repeat(4000)} <!-- y --> a`, '## S', 'f')).toMatch(/^## S x `{4000} a$/);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('tells 7 days from 6 days, and from 7 days and a second', () => {
    const read = (earliest: string): boolean => lapsesAfterSevenDays(must(waitRecord(stated('2026-12-17T08:20:52Z', earliest), 'f')));
    expect([read('2026-12-24T08:20:52Z'), read('2026-12-23T08:20:52Z'), read('2026-12-24T08:20:53Z')]).toEqual([true, false, false]);
  });

  it('keeps a section to its own heading level, and reads past a # line in a fenced block', () => {
    const text = '## A\none\n### B\ntwo\n  ```bash\n# comment\n  ```\n## C\nthree';
    expect([section(text, '## A', 'f'), section(text, '### B', 'f')]).toEqual(['## A one ### B two ```bash # comment ```', '### B two ```bash # comment ```']);
    expect(() => section(text, '## D', 'f')).toThrow(/^f: no heading/);
    expect(section('## A\n~~~\n# x\n```\n## y\n~~~\none\n## B', '## A', 'f')).toBe('## A ~~~ # x ``` ## y ~~~ one');
  });

  it('reads the rollback check and its start, and refuses a missing, doubled, partial or unbounded one', () => {
    expect(rollbackCheck(`text ${command('2026-12-17T08:08:08Z')} text ${listing()}`, 'f')).toMatchObject({ since: '2026-12-17T08:08:08Z' });
    expect(rollbackCheck('```bash make pages-deployment ```', 'f')).toMatch(/^f: .*found 0/);
    expect(rollbackCheck(`${command('2026-12-17T08:08:08Z')} ${command('2026-12-18T08:08:08Z')}`, 'f')).toMatch(/found 2/);
    for (const part of COMMAND_PARTS) {
      expect(rollbackCheck(command('2026-12-17T08:08:08Z', COMMAND_PARTS.filter((each) => each !== part)), 'f')).toContain(part);
    }
    expect(rollbackCheck(`\`\`\`bash ${COMMAND_PARTS.join(' ')} ${ROLLBACK_COMPARE} \`\`\``, 'f')).toMatch(/start time/);
  });

  it('refuses a rollback check whose missing marker no longer reads as `no (...)` on the printed line', () => {
    const neutered = (from: string, to: string): string => command('2026-12-17T08:08:08Z').replace(from, to);
    expect(rollbackCheck(neutered('|| kept="no', '|| kept="yes'), 'f')).toMatch(/lacks/);
    expect(rollbackCheck(neutered('" || kept=', '" && kept='), 'f')).toMatch(/lacks/);
    expect(rollbackCheck(neutered('})" done printf', '})" done kept=yes printf'), 'f')).toMatch(/lacks/);
  });

  it('reads the guard-file listing, and refuses a missing, doubled or partial one', () => {
    expect(guardFileListing(`${command('2026-12-17T08:08:08Z')} ${listing()}`, 'f')).toContain(LISTING_PARTS[1]);
    expect(guardFileListing(command('2026-12-17T08:08:08Z'), 'f')).toMatch(/^problem: f: .*found 0/);
    expect(guardFileListing(`${listing()} ${listing()}`, 'f')).toMatch(/found 2/);
    for (const part of LISTING_PARTS) {
      expect(guardFileListing(listing(LISTING_PARTS.filter((each) => each !== part)), 'f')).toContain(part);
    }
    const narrowed = (from: string, to: string): string => guardFileListing(listing().replace(from, to), 'f');
    expect([narrowed(' --paginate', ''), narrowed('identical)', 'identical | diverged)'), narrowed(' src/app/storage.ts', '')])
      .toEqual([expect.stringMatching(/lacks/), expect.stringMatching(/lacks/), expect.stringMatching(/lacks/)]);
  });

  it('refuses a listing narrowed between its projection and its loop (#844)', () => {
    const narrowed = (from: string, to: string): string => guardFileListing(listing().replace(from, to), 'f');
    expect(listing()).toContain(`'.[] | "`);
    expect([
      narrowed(`'.[] | "`, `'.[0] | "`),
      narrowed(`"' | while`, `"' | head -1 | while`),
      narrowed(`'.[] | "`, `'.[] | select((.parents | length) == 1) | "`),
      narrowed(' src/app/platform.ts', ''),
    ]).toEqual(Array.from({ length: 4 }, () => expect.stringMatching(/lacks/)));
  });

  it('states the scope as a list of the files the listing names', () => {
    expect(LISTING_SCOPE).toBe('It covers only `src/app/saveSlot.ts`, `src/app/storage.ts` and `src/app/platform.ts`. An edit to any other file falls outside this check');
  });

  it('refuses a pass rule with an extra allowed ending, or a sentence between it and the stop', () => {
    const rule = (text: string): boolean => text.includes(PASS_RULE);
    const exact = 'Every line must end in `ahead yes` or `identical yes`. Anything else stops the bump: report it.';
    expect(rule(exact)).toBe(true);
    expect(rule(exact.replace('`identical yes`.', '`identical yes`, or `behind yes`.'))).toBe(false);
    expect(rule(exact.replace('`identical yes`.', '`identical yes`. Lines ending `behind yes` pass too.'))).toBe(false);
  });

  it('refuses a date other than the known ones, and a #746 date stated twice', () => {
    const known = ['2026-12-17T08:20:52Z'];
    expect(strayDates('served 2026-12-17T08:20:52Z; #746 2026-12-16T04:46Z, 2026-12-23T04:46Z', known, 'f')).toEqual([]);
    expect(strayDates('it may land from 2026-12-23 or on 24 December', known, 'f')).toEqual(['f: 2026-12-23', 'f: 24 December']);
    expect(strayDates('#746 2026-12-23T04:46Z. In practice #688 may land from 2026-12-23T04:46Z.', known, 'f'))
      .toEqual(['f: 2026-12-23T04:46Z (stated twice)']);
  });

  it('refuses a date with the month first or abbreviated, and leaves words that only start like a month', () => {
    expect(strayDates('on December 23, or Dec 23, or Dec. 23, or 23 Dec, or Sept 3', [], 'f'))
      .toEqual(['f: 23 Dec', 'f: December 23', 'f: Dec 23', 'f: Dec. 23', 'f: Sept 3']);
    expect(strayDates('2 Decisions, March 2026 builds, Mayday 3, a 4/4 shard, #783 Junk 5', [], 'f')).toEqual([]);
  });

  it('refuses an ordinal date either way round, and leaves ordinals that are not dates (#844)', () => {
    expect(strayDates('on Dec. 23rd, or 23rd December, or 1st Jan, or May 2nd, or 4th of July', [], 'f'))
      .toEqual(['f: 23rd December', 'f: 1st Jan', 'f: 4th of July', 'f: Dec. 23rd', 'f: May 2nd']);
    expect(strayDates('the 3rd Decision, 2nd Mayday, March 4thly, a 4/4 shard', [], 'f')).toEqual([]);
  });
});
