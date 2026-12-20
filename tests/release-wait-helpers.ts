/**
 * Readers for the #688 wait record (#786), shared by tests/release-wait-record.spec.ts and
 * tests/release-wait-restart.spec.ts: the record, the rollback check, the guard-file listing and stray dates, read from
 * the visible text of a doc section. Reads strings only.
 */
export const RELEASE_DOC = 'docs/RELEASE.md';
export const SKILL = '.claude/skills/save-schema-change/SKILL.md';
export const WAIT_MS = 7 * 24 * 60 * 60 * 1000;
export const ISO = String.raw`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z`;
export const RECORD = new RegExp(String.raw`served(?: it)? at (${ISO}) \(deployment (\d+)\), so the wait lapses no earlier than (${ISO})`, 'g');
// The record must sit in the sentence or two that name the release, so it cannot be read as another release's.
export const RELEASE_NAME_WINDOW = 160;
export const RELEASE_COMMIT = '`c704e22`';
export const ROLLBACK_COMPARE = 'compare/c704e22...';
// The replaced wait after #746, kept as history in both sections; each may be stated once, and no other date at all.
export const HISTORY_746 = ['2026-12-16T04:46Z', '2026-12-23T04:46Z'];
// A month name, in full or abbreviated (with or without a full stop), that cannot run on into a longer word.
export const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?![a-z])\.?`;
// A day of the month, as a number or an ordinal ("23rd", #844).
export const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
// A date with an optional time to the minute or second, or a day and a month in words either way round.
export const DATES = [
  /\b\d{4}-\d{2}-\d{2}(?:T\d\d:\d\d:\d\dZ|T\d\d:\d\dZ)?/g,
  new RegExp(String.raw`\b${DAY}(?: of)? ${MONTH}`, 'g'),
  new RegExp(String.raw`\b${MONTH} ${DAY}\b`, 'g'),
];
/**
 * Code each deployed commit must still hold, so a revert on `main` (RELEASE.md's rollback method) is caught although
 * the deployed commit stays a descendant of `c704e22`: #783's refusal to write over a foreign save, and #746's hold of a
 * newer save. The spec also checks that today's files still contain each marker.
 */
export const GUARDS: readonly (readonly [path: string, marker: string])[] = [
  ['src/app/saveSlot.ts', 'throw new SaveYieldedError'],
  ['src/app/storage.ts', 'instanceof SaveVersionError'],
];
/**
 * The parts that give the rollback check its meaning: every page, only Pages deployments, ancestry, and each guard at
 * that commit, where a missing marker must leave `kept` as `no (...)` up to the printed line.
 */
export const COMMAND_PARTS = [
  `gh api --paginate "$repo/deployments?environment=github-pages&per_page=100"`,
  `gh api "$repo/${ROLLBACK_COMPARE}$sha" --jq '.status'`,
  `kept=yes for guard in ${GUARDS.map(([path, marker]) => `'${path}:${marker}'`).join(' ')}; do`,
  `gh api -H 'Accept: application/vnd.github.raw+json' "$repo/contents/\${guard%%:*}?ref=$sha" | grep -qF "\${guard#*:}" ||` +
    ` kept="no (\${guard%%:*})" done printf '%s %s %s %s\\n' "$id" "\${sha:0:7}" "$status" "$kept"`,
];
// The pass rule with its closing full stop, then at once the sentence that stops the bump, so no ending can be added.
export const PASS_RULE = 'Every line must end in `ahead yes` or `identical yes`. Anything else stops the bump';
/**
 * The listing of commits on `main` that touched a save file since `c704e22` (#842, #844): each file's whole history on
 * every page, bounded by ancestry rather than by date, dropping only commits `c704e22` holds, so an error is printed.
 */
export const LISTING_ID = 'commits?sha=main&path=';
// The save files it covers: the two guard files and the native storage adapter the #786 assumptions rest on (#844).
export const LISTED_FILES = [...GUARDS.map(([path]) => path), 'src/app/platform.ts'];
export const LISTING_PROJECTION = String.raw`--jq '.[] | "\(.sha) \(.commit.message | split("\n")[0])"' | while read -r sha subject; do`;
export const LISTING_PARTS = [
  `for path in ${LISTED_FILES.join(' ')}; do`,
  `gh api --paginate "$repo/${LISTING_ID}$path&per_page=100"`,
  // From the projection through the loop as one part, so nothing can narrow the list in between (#844).
  `${LISTING_PROJECTION} status=$(gh api "$repo/${ROLLBACK_COMPARE}$sha" --jq '.status')` +
    ` case $status in behind | identical) ;; *) printf '%s %s %s %s\\n' "$path" "\${sha:0:7}" "$status" "$subject" ;; esac done`,
];
export const quoted = (paths: readonly string[]): string => paths.map((path) => `\`${path}\``).join(', ').replace(/, (?=[^,]*$)/, ' and ');
export const LISTING_SCOPE = `It covers only ${quoted(LISTED_FILES)}. An edit to any other file falls outside this check`;
export const LISTING_RULE = 'Whoever lands #688 lists each line in the #688 PR. A commit not already reviewed as preserving the guards goes to the maintainer';

export interface WaitRecord { served: string; deployment: string; earliest: string }
export interface RollbackCheck { command: string; since: string }

/**
 * Code a reader sees as written (#844). A fence: three or more backticks (with no backtick after them on the line) or
 * tildes, up to a line of at least as many of the same character, or the end of the file. An indented block: lines
 * indented four spaces or a tab, after a blank line or at the start. An inline span: a whole run of backticks up to
 * the next run of the same length within the paragraph. Each part is anchored, so the scan stays linear. A limit: indent
 * is counted from the margin, so a list item's indented paragraph reads as code, which keeps its comments visible.
 */
export const FENCE = String.raw`^ {0,3}((\`|~)\2{2,})(?:(?<=\`)[^\`\n]*|(?<=~).*)$(?:[\s\S]*?\n {0,3}\1\2*[ \t]*$|[\s\S]*)`;
export const INDENTED = String.raw`(?:(?<![\s\S])|(?<=\n[ \t]*\n))(?: {4}|\t).*(?:\n(?: {4}|\t|[ \t]*$).*)*`;
export const SPAN = String.raw`(?<!\`)(\`+)(?!\`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!\`)\3(?!\`)`;
// An HTML comment, closed or running to the end of the file.
export const COMMENT = String.raw`<!--[\s\S]*?(?:-->|(?![\s\S]))`;
export const CODE_OR_COMMENT = new RegExp([FENCE, INDENTED, SPAN, COMMENT].join('|'), 'gm');

/**
 * The text a reader sees: HTML comments are not rendered, so they cannot hold the record. `<!--` or `-->` inside code
 * is shown as code, so code is kept as it is. A comment that starts first hides any code inside it.
 */
export const visible = (text: string): string => text.replace(CODE_OR_COMMENT, (found) => (found.startsWith('<!--') ? '' : found));

/** The fence open after `line`: it opens on a run of backticks or tildes and closes on a run at least as long of the same. */
export function fenceAfter(open: string, line: string): string {
  const run = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
  if (run === undefined) return open;
  if (open === '') return run;
  return run.startsWith(open) ? '' : open;
}

/**
 * Whitespace-collapsed visible text from a heading line that starts with `heading` up to the next heading of that level or
 * higher. A `#` line inside a fenced block (backticks or tildes) is code, not a heading, so it does not end the section.
 */
export function section(text: string, heading: string, file: string): string {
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
export function waitRecord(text: string, file: string): WaitRecord | string {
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

export const lapsesAfterSevenDays = (record: WaitRecord): boolean => Date.parse(record.earliest) - Date.parse(record.served) === WAIT_MS;

/**
 * The one fenced bash block in `text` that contains `id` (and none of `unlike`) and holds every one of `parts`, or why
 * not. `what` names the block in the message.
 */
export function fencedCommand(text: string, file: string, what: string, id: string, parts: readonly string[], unlike = ''): { command: string } | string {
  const blocks = [...text.matchAll(/```bash (.*?) ```/g)]
    .map((found) => found[1] ?? '')
    .filter((block) => block.includes(id) && (unlike === '' || !block.includes(unlike)));
  if (blocks.length !== 1) return `${file}: expected one ${what} with ${id}, found ${String(blocks.length)}`;
  const command = blocks[0] ?? '';
  const missing = parts.filter((part) => !command.includes(part));
  return missing.length > 0 ? `${file}: the ${what} lacks ${missing.join(' | ')}` : { command };
}

/** The fenced rollback check (the one that compares deployments with the release commit), or why there is not exactly one. */
export function rollbackCheck(text: string, file: string): RollbackCheck | string {
  const found = fencedCommand(text, file, 'rollback check', ROLLBACK_COMPARE, COMMAND_PARTS, LISTING_ID);
  if (typeof found === 'string') return found;
  const { command } = found;
  const since = new RegExp(String.raw`select\(\.created_at >= "(${ISO})"\)`).exec(command)?.[1];
  return since === undefined ? `${file}: the rollback check does not select deployments by a start time` : { command, since };
}

/** The fenced listing of guard-file commits since the release commit, or why there is not exactly one complete one. */
export function guardFileListing(text: string, file: string): string {
  const found = fencedCommand(text, file, 'guard-file listing', LISTING_ID, LISTING_PARTS);
  return typeof found === 'string' ? `problem: ${found}` : found.command;
}

/** Dates in `text` other than the record's, the rollback start and the #746 history (each of those stated once). */
export function strayDates(text: string, known: readonly string[], file: string): string[] {
  const found = DATES.flatMap((pattern) => text.match(pattern) ?? []);
  const stray = found.filter((date) => !known.includes(date) && !HISTORY_746.includes(date));
  const repeated = HISTORY_746.filter((date) => found.filter((each) => each === date).length > 1);
  return [...stray, ...repeated.map((date) => `${date} (stated twice)`)].map((problem) => `${file}: ${problem}`);
}

export function must<T>(value: T | string): T {
  if (typeof value === 'string') throw new Error(value);
  return value;
}
