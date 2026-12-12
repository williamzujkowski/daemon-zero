/**
 * The deal (#659): which finds of a deck are planted this iteration. One pure function of the deck, the iteration, the
 * campaign salt and the lineage's own unmarked takes, so a reload, an export and a replay all deal the same finds. It
 * defeats fixed habits, not analysis: the rule is public and the save is plain JSON. Tells are the main defence.
 */

/** One unmarked take of a deck's find: the iteration it was made in and the find taken. */
export interface TakeRecord { iteration: number; member: string }

/** How many unmarked takes a deck remembers; the oldest drops first. */
export const TAKE_HISTORY_LIMIT = 6;
/** The longest repeating pattern the deal looks for in those takes. */
const MAX_PERIOD = 4;

/**
 * Where the lineage is expected to take next, from its takes oldest first. The smallest period q that is witnessed on
 * the newest entries (q below the length, so at least one comparison is always made) predicts the entry q back; with
 * no witnessed period the prediction is the last take, and with no take there is none.
 */
function predicted(taken: readonly number[]): number | undefined {
  const length = taken.length;
  for (let q = 1; q <= MAX_PERIOD && q < length; q++) {
    const witnessed = Math.min(length - q, q);
    let holds = true;
    for (let t = length - witnessed; t < length; t++) holds &&= taken[t] === taken[t - q];
    if (holds) return taken[length - q];
  }
  return taken[length - 1];
}

/**
 * The planted members of a deck, in rank order: the predicted member first, then the rest by rotation. `salt` null
 * reads as 0. A history entry naming a find the deck does not have is skipped, and a deck that cannot be split
 * (plantedCount outside 1..size-1 is refused by integrity) plants at most what it holds.
 */
export function dealPlanted(members: readonly string[], plantedCount: number, iteration: number, salt: number | null, history: readonly TakeRecord[]): string[] {
  const n = members.length;
  if (n === 0 || plantedCount <= 0) return [];
  const rot = (((iteration - 2 + (salt ?? 0)) % n) + n) % n;
  const taken = history.map((entry) => members.indexOf(entry.member)).filter((index) => index >= 0);
  const prediction = predicted(taken);
  const rank = (index: number): number => (index === prediction ? -1 : (((index - rot) % n) + n) % n);
  return members.map((_, index) => index).sort((a, b) => rank(a) - rank(b)).slice(0, plantedCount)
    .map((index) => members[index]).filter((member): member is string => member !== undefined);
}

/**
 * The history after an unmarked take of `member` in `iteration`: it replaces this iteration's entry if there is one
 * and appends otherwise, and the oldest entry drops at seven. An iteration with no unmarked take adds nothing.
 */
export function recordTake(history: readonly TakeRecord[], iteration: number, member: string): TakeRecord[] {
  const kept = history.filter((entry) => entry.iteration !== iteration);
  return [...kept, { iteration, member }].slice(-TAKE_HISTORY_LIMIT);
}
