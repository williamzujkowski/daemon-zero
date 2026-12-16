/**
 * The exchange id ledger (#688 fix (a), R5, TA11 and TA12): content keeps the ledger, every mutation is caught by the
 * same checker, and the deferred fence asks for a save version bump at the first id change. Plays nothing.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { SCHEMA_VERSION } from '../src/engine';
import { fenceProblem, ledgerProblems, type Fence, type LedgerEntry } from './exchange-id-ledger';
import fenceFile from './fixtures/exchange-id-fence.json';
import ledgerFile from './fixtures/shipped-exchange-ids.json';
import { shippedIds, withAskLater, withRenamedAnswer, type ShippedId } from './opening-line-helpers';

const RULE = 'DESIGN, the evaluator\'s notes (#688): an id that has shipped is never reused for any note, turn, answer or request. A build that removes one marks it retired in tests/fixtures/shipped-exchange-ids.json; a new id gets a new line.';

const ledger = ledgerFile.ids as LedgerEntry[];
const fence = fenceFile as Fence;
const content = shippedIds(CONTENT);
const NOTE = 'exg_guest_first_note';

/** `content` with the entry matching `id` replaced by `edit`'s result, or removed when it returns null. */
function edited(list: readonly ShippedId[], id: string, edit: (entry: ShippedId) => ShippedId | null): ShippedId[] {
  return list.flatMap((entry) => {
    if (entry.id !== id) return [entry];
    const next = edit(entry);
    return next === null ? [] : [next];
  });
}

const retired = (list: readonly LedgerEntry[], id: string): LedgerEntry[] => list.map((entry) => (entry.id === id ? { ...entry, retired: '#999' } : entry));
const added: ShippedId = { type: 'answer', note: NOTE, turn: 0, id: 'later_decline', kind: 'decline' };

describe('the ledger (#688 fix (a), R5)', () => {
  it('content keeps it', () => {
    expect(ledgerProblems(content, ledger), RULE).toEqual([]);
  });

  it('an added id needs a ledger line', () => {
    expect(ledgerProblems([...content, added], ledger)).toEqual([`id:${NOTE}/later_decline ships without a ledger line`]);
    expect(ledgerProblems([...content, added], [...ledger, added])).toEqual([]);
  });

  it('a removed id must be marked retired, never deleted', () => {
    const removed = edited(content, 'no_memory', () => null);
    expect(ledgerProblems(removed, ledger)).toEqual([`id:${NOTE}/no_memory is gone from content without being marked retired`]);
    expect(ledgerProblems(removed, retired(ledger, 'no_memory'))).toEqual([]);
  });

  it('a rename reports both lines', () => {
    const renamed = edited(content, 'no_memory', (entry) => ({ ...entry, id: 'no_memory_v2' }));
    expect(ledgerProblems(renamed, ledger)).toEqual([
      `id:${NOTE}/no_memory_v2 ships without a ledger line`,
      `id:${NOTE}/no_memory is gone from content without being marked retired`,
    ]);
  });

  it('a renamed note reports every line of it, under both names (#742, YY1 N4)', () => {
    const renamed = content.map((entry) => ({ ...entry, note: entry.note === NOTE ? 'exg_guest_first_note_v2' : entry.note }));
    const problems = ledgerProblems(renamed, ledger);
    expect(problems).toContain('note:exg_guest_first_note_v2 ships without a ledger line');
    expect(problems).toContain(`note:${NOTE} is gone from content without being marked retired`);
    expect(problems).toContain('id:exg_guest_first_note_v2/no_memory ships without a ledger line');
    const lines = content.filter((entry) => entry.note === NOTE).length;
    expect(lines).toBeGreaterThan(1);
    expect(problems).toHaveLength(2 * lines);
  });

  it.each([
    ['a kind change', edited(content, 'no_calls', (entry) => ({ ...entry, kind: 'partial' }))],
    ['an id moved to another turn', edited(content, 'no_calls', (entry) => ({ ...entry, turn: 1 }))],
    ['an answer turned into a request', edited(content, 'no_calls', ({ note, id }) => ({ type: 'request', note, id: id ?? '', kind: 'trust' }))],
    ['a turn asking about another topic', content.map((entry) => (entry.type === 'turn' && entry.turn === 1 ? { ...entry, topic: 'probed_filter' } : entry))],
  ])('%s is reported', (_name, changed) => {
    expect(ledgerProblems(changed, ledger)).toHaveLength(1);
    expect(ledgerProblems(changed, ledger)[0]).toMatch(/ ships as .* but the ledger records /);
  });

  it('a retired id is never reused, as the same type or another', () => {
    const removed = retired(ledger, 'no_memory');
    expect(ledgerProblems(content, removed)).toEqual([`id:${NOTE}/no_memory was retired in #999 and is never reused`]);
    const asRequest = [...edited(content, 'no_memory', () => null), { type: 'request', note: NOTE, id: 'no_memory', kind: 'trust' } as ShippedId];
    expect(ledgerProblems(asRequest, removed)).toEqual([`id:${NOTE}/no_memory was retired in #999 and is never reused`]);
  });

  it('a line is never repeated', () => {
    const first = ledger[0];
    if (first === undefined) throw new Error('empty ledger');
    expect(ledgerProblems(content, [...ledger, first])).toEqual([`note:${NOTE} appears twice in the ledger`]);
  });

  it('reads every id type from real content: a renamed answer and an added request, each through buildRegistry (UU2 N4)', () => {
    expect(ledgerProblems(shippedIds(withRenamedAnswer(3, 'no_answer_table', 'no_answer_table_v2')), ledger)).toEqual([
      `id:${NOTE}/no_answer_table_v2 ships without a ledger line`,
      `id:${NOTE}/no_answer_table is gone from content without being marked retired`,
    ]);
    expect(ledgerProblems(shippedIds(withAskLater(3)), ledger)).toEqual([`id:${NOTE}/ask_later ships without a ledger line`]);
  });
});

describe('the deferred fence (#688 fix (a), maintainer decision 7756053312)', () => {
  it('holds for the ledger and save version on this build', () => {
    expect(fenceProblem(ledger, fence, SCHEMA_VERSION), RULE).toBeNull();
  });

  it('records a save version this build has reached, so an upward edit of the fence is caught (#742, YY1 N2)', () => {
    expect(fence.schemaVersion).toBeLessThanOrEqual(SCHEMA_VERSION);
  });

  it('asks for a version past the fence once an id is added, until it is bumped', () => {
    expect(fenceProblem([...ledger, added], fence, fence.schemaVersion)).toMatch(/SCHEMA_VERSION must be past 45, not 45/);
    expect(fenceProblem([...ledger, added], fence, fence.schemaVersion + 1)).toBeNull();
  });

  it('reads a line with its keys reordered as changed, and asks for the bump: it fails safe (tests/fixtures/README.md)', () => {
    const reordered = ledger.map((entry) => Object.fromEntries(Object.entries(entry).reverse()) as LedgerEntry);
    expect(ledgerProblems(content, reordered)).toEqual([]);
    expect(fenceProblem(reordered, fence, fence.schemaVersion)).toMatch(/SCHEMA_VERSION must be past/);
  });

  it('compares entries, not counts: a retirement changes no count and still needs the bump', () => {
    expect(retired(ledger, 'no_memory')).toHaveLength(ledger.length);
    expect(fenceProblem(retired(ledger, 'no_memory'), fence, fence.schemaVersion)).toMatch(/SCHEMA_VERSION must be past/);
  });

  it('catches a deleted line the checker cannot see, until the bump; after it, only review can (DESIGN)', () => {
    const deleted = ledger.filter((entry) => entry.id !== 'no_memory');
    expect(ledgerProblems(edited(content, 'no_memory', () => null), deleted)).toEqual([]);
    expect(fenceProblem(deleted, fence, fence.schemaVersion)).toMatch(/SCHEMA_VERSION must be past/);
  });
});
