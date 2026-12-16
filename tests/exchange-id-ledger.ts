/**
 * The exchange id ledger's one checker (#688 fix (a), R5): an id that has shipped is never reused for any note, turn,
 * answer or request, and a removed one is marked retired, never deleted. Pure, so the real ledger and every mutation
 * case go through the same function. A test rather than an integrity check: it reads content history, which the
 * shipped bundle does not hold.
 */
import type { ShippedId } from './opening-line-helpers';

/** One ledger line: a shipped id and its place, retired by the PR that removed it. */
export type LedgerEntry = ShippedId & { retired?: string };

/**
 * Where an id lives in the save's own key space: a note by its id, a turn by its note and index, and an answer or a
 * request by its note and id together, since integrity gives them one id space and a save can name either.
 */
function key(entry: ShippedId): string {
  if (entry.type === 'note') return `note:${entry.note}`;
  if (entry.type === 'turn') return `turn:${entry.note}#${String(entry.turn)}`;
  return `id:${entry.note}/${entry.id ?? ''}`;
}

/** Its type, turn, topic and kind: anything a save's statement relies on beside the id. */
function place(entry: ShippedId): string {
  return JSON.stringify({ type: entry.type, turn: entry.turn ?? null, topic: entry.topic ?? null, kind: entry.kind ?? null });
}

function indexed(ledger: readonly LedgerEntry[], problems: string[]): Map<string, LedgerEntry> {
  const lines = new Map<string, LedgerEntry>();
  for (const entry of ledger) {
    if (lines.has(key(entry))) problems.push(`${key(entry)} appears twice in the ledger`);
    lines.set(key(entry), entry);
  }
  return lines;
}

/** Every way `content` breaks the ledger, in both directions; empty when it keeps it. */
export function ledgerProblems(content: readonly ShippedId[], ledger: readonly LedgerEntry[]): string[] {
  const problems: string[] = [];
  const lines = indexed(ledger, problems);
  const shipped = new Set(content.map(key));
  for (const entry of content) {
    const line = lines.get(key(entry));
    if (line === undefined) problems.push(`${key(entry)} ships without a ledger line`);
    else if (line.retired !== undefined) problems.push(`${key(entry)} was retired in ${line.retired} and is never reused`);
    else if (place(line) !== place(entry)) problems.push(`${key(entry)} ships as ${place(entry)} but the ledger records ${place(line)}`);
  }
  for (const line of ledger) {
    if (line.retired === undefined && !shipped.has(key(line))) problems.push(`${key(line)} is gone from content without being marked retired`);
  }
  return problems;
}

/** The ledger and `SCHEMA_VERSION` on main when fix (a) merged. */
export interface Fence { schemaVersion: number; ids: LedgerEntry[] }

const canonical = (ledger: readonly LedgerEntry[]): string => JSON.stringify(ledger.map((entry) => JSON.stringify(entry)).sort());

/**
 * F, deferred (maintainer decision 7756053312): once the ledger's entries differ from the fence's (an id added or
 * retired; entries compared, not counted), the save version must be past the fence's, so a build without fix (a)
 * refuses a save naming a changed id by version instead of showing her window.
 */
export function fenceProblem(ledger: readonly LedgerEntry[], fence: Fence, schemaVersion: number): string | null {
  if (canonical(ledger) === canonical(fence.ids) || schemaVersion > fence.schemaVersion) return null;
  return `the ledger changed since fix (a), so SCHEMA_VERSION must be past ${String(fence.schemaVersion)}, not ${String(schemaVersion)}`;
}
