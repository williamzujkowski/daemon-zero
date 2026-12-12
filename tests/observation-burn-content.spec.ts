/**
 * A content change to a tell never refuses a played save (#671, S1): `burnAfter` lowered below a held count loads and
 * burns at the next dodge, raised keeps a saved burn, and a burned tell content no longer has is reconciled away. Also
 * the lineage lists: known tells exclude burned ones, and retired tells name the run each was retired in.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, RAW_CONTENT, type ContentRegistry, type RawContent } from '../src/content';
import { deserialize, findTells, learnedTells, retiredTells, serialize, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { atFinds, KEY, meet, nextRun, QUEUE, record, toRun } from './observation-helpers';

type Json = Record<string, any>;

/** Shipped content with `change` applied to the raw manifests. */
function content(change: (raw: Json) => void): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json; change(raw);
  return buildRegistry(raw as RawContent);
}
const withBurnAfter = (n: number) => content((raw) => { raw.observation.tells.find((t: Json) => t.id === 'never_read').burnAfter = n; });
const withoutNeverRead = () => content((raw) => {
  raw.observation.tells = raw.observation.tells.filter((t: Json) => t.id !== 'never_read');
  for (const d of raw.dilemmas.dilemmas) if (d.observation) d.observation.tells = ['eval_redteam'];
});

/** Iteration 3 with never_read armed and dodged once (the reservation planted, declined with the tell present). */
function dodgedOnce(): GameState {
  const armed = atFinds(nextRun(meet(meet(atFinds(toRun(2)), KEY, 'inspect'), QUEUE, 'take')));
  return meet(meet(armed, KEY, 'leave'), QUEUE, 'leave');
}

describe('burnAfter changed after play (S1)', () => {
  it('lowered below a held count: the save loads unburned and burns at the next dodge', () => {
    const lower = withBurnAfter(1);
    const loaded = deserialize(serialize(nextRun(dodgedOnce())), lower);
    expect(record(loaded).tells.never_read).toEqual({ armed: true, dodges: 1, burnedAt: null });
    const fourth = meet(meet(atFinds(loaded, lower), KEY, 'leave', lower), QUEUE, 'leave', lower);
    expect(record(fourth).tells.never_read).toEqual({ armed: true, dodges: 2, burnedAt: 4 });
  });

  it('raised: a saved burn is kept and the tell stays off the card', () => {
    const fourth = atFinds(nextRun(dodgedOnce()));
    const burned = meet(meet(fourth, KEY, 'leave'), QUEUE, 'leave');
    expect(record(burned).tells.never_read?.burnedAt).toBe(4);
    const higher = withBurnAfter(5);
    const loaded = deserialize(serialize(burned), higher);
    expect(record(loaded).tells.never_read).toEqual({ armed: true, dodges: 2, burnedAt: 4 });
    expect(findTells(loaded, QUEUE, higher)).toEqual([]);
  });

  it('a burned tell content no longer has is reconciled away', () => {
    const burned = meet(meet(atFinds(nextRun(dodgedOnce())), KEY, 'leave'), QUEUE, 'leave');
    const loaded = deserialize(serialize(burned), withoutNeverRead());
    expect(record(loaded).tells).toEqual({});
  });
});

describe('the lineage lists', () => {
  it('a burned tell leaves the learned list and is listed as retired with its run', () => {
    const once = dodgedOnce();
    expect(learnedTells(once, preview).map((tell) => tell.id)).toEqual(['never_read']);
    expect(retiredTells(once, preview)).toEqual([]);
    const burned = meet(meet(atFinds(nextRun(once)), KEY, 'leave'), QUEUE, 'leave');
    expect(learnedTells(burned, preview)).toEqual([]);
    expect(retiredTells(burned, preview)).toEqual([{ id: 'never_read', name: 'Never read', burnedAt: 4,
      retired: 'TELL_RETIRED: The finds left for me no longer start their access histories with me. Whoever leaves them saw the unread ones being avoided, and now reads each one before it is put down.' }]);
  });
});
