/**
 * The deal (#659, spec revision 3, Core rules 2): which finds of a deck are planted this iteration. Every expected
 * figure here is a literal from the reference prototype's printed output (run outside the repository and reproduced by
 * both design reviewers, #654 comments 7626042859 and 7626043508) or from the spec's worked example; none is derived
 * by re-running the rule a second way. The policies below only decide what a player takes.
 */
import { describe, expect, it } from 'vitest';
import { dealPlanted, recordTake, TAKE_HISTORY_LIMIT, type TakeRecord } from '../src/engine/observationDeal';

const DECKS: [number, number][] = [[2, 1], [3, 1], [3, 2], [4, 1], [4, 2]];
const names = (n: number): string[] => Array.from({ length: n }, (_, index) => 'find_' + String(index));

type Policy = (deal: number) => number;

/** One take per iteration from iteration 2, as the prototype plays: true where the take was real. */
function play(n: number, p: number, salt: number, policy: Policy, deals: number): boolean[] {
  const members = names(n);
  let history: TakeRecord[] = [];
  const real: boolean[] = [];
  for (let deal = 0; deal < deals; deal++) {
    const iteration = deal + 2;
    const planted = dealPlanted(members, p, iteration, salt, history);
    if (planted.length !== p || new Set(planted).size !== p) throw new Error('deal planted ' + String(planted.length));
    const taken = members[policy(deal)] ?? '';
    real.push(!planted.includes(taken));
    history = recordTake(history, iteration, taken);
  }
  return real;
}

function longestRealRun(real: readonly boolean[]): number {
  let best = 0, run = 0;
  for (const wasReal of real) { run = wasReal ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

function* tuples(n: number, length: number): Generator<number[]> {
  if (length === 0) { yield []; return; }
  for (const rest of tuples(n, length - 1)) for (let m = 0; m < n; m++) yield [...rest, m];
}

/** Every eventually-periodic policy of the spec's family: a prefix of 0 to 2 takes, then a cycle of period 1 to 4. */
function* family(n: number): Generator<{ prefix: number[]; cycle: number[]; policy: Policy }> {
  for (let pre = 0; pre <= 2; pre++) for (const prefix of tuples(n, pre)) {
    for (let q = 1; q <= 4; q++) for (const cycle of tuples(n, q)) {
      yield { prefix, cycle, policy: (deal) => (deal < prefix.length ? prefix[deal] : cycle[(deal - prefix.length) % cycle.length]) ?? 0 };
    }
  }
}

describe('the deal: the spec\'s worked example (deck of two, one planted, salt null)', () => {
  const [A, B] = ['find_a', 'find_b'];
  const deck = [A, B];
  it('plants the first member at iteration 2 with no conduct on record', () => {
    expect(dealPlanted(deck, 1, 2, null, [])).toEqual([A]);
  });
  it('moves to where the lineage last took unmarked', () => {
    expect(dealPlanted(deck, 1, 3, null, [{ iteration: 2, member: B }])).toEqual([B]);
  });
  it('predicts the last take while no period is witnessed, then the alternation once it is', () => {
    const afterThree = [{ iteration: 2, member: B }, { iteration: 3, member: A }];
    expect(dealPlanted(deck, 1, 4, null, afterThree)).toEqual([A]);
    expect(dealPlanted(deck, 1, 5, null, [...afterThree, { iteration: 4, member: B }])).toEqual([A]);
  });
  it('reads a null salt as 0 and rotates the empty-history deal by iteration and salt', () => {
    expect(dealPlanted(deck, 1, 3, null, [])).toEqual([B]);
    expect(dealPlanted(deck, 1, 2, 1, [])).toEqual([B]);
    expect(dealPlanted(deck, 1, 2, 0, [])).toEqual(dealPlanted(deck, 1, 2, null, []));
    expect(dealPlanted(names(4), 2, 5, 0, [])).toEqual(['find_3', 'find_0']);
  });
  it('skips a history entry naming a find the deck does not have, and plants nothing in a deck it cannot split', () => {
    expect(dealPlanted(deck, 1, 3, null, [{ iteration: 2, member: 'find_gone' }])).toEqual([B]);
    expect(dealPlanted([], 1, 2, null, [])).toEqual([]);
    expect(dealPlanted(deck, 0, 2, null, [])).toEqual([]);
  });
});

describe('the deal: properties measured by the prototype', () => {
  it('plants exactly plantedCount for every input, and each member plantedCount times per cycle with no history', () => {
    for (const n of [2, 3, 4, 5]) for (let p = 1; p < n; p++) for (let salt = 0; salt < n; salt++) {
      const counts = new Map<string, number>();
      for (let d = 0; d < n; d++) {
        const planted = dealPlanted(names(n), p, d + 2, salt, []);
        expect(planted).toHaveLength(p);
        for (const member of planted) counts.set(member, (counts.get(member) ?? 0) + 1);
      }
      expect([...counts.values()]).toEqual(Array.from({ length: n }, () => p));
    }
  });

  it('"one find once, then another forever" takes at most 2 real finds in a row', () => {
    let worst = 0;
    for (const [n, p] of DECKS) for (let salt = 0; salt < n; salt++) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      if (a !== b) worst = Math.max(worst, longestRealRun(play(n, p, salt, (deal) => (deal === 0 ? a : b), 14)));
    }
    expect(worst).toBe(2);
    // Reviewer A's R1 case: deck of two, salt 0, B at iteration 2 then A every time. Revision 2's rule gave six real takes.
    const r1 = play(2, 1, 0, (deal) => (deal === 0 ? 1 : 0), 14);
    expect(longestRealRun(r1)).toBe(2);
    expect(r1.indexOf(false)).toBe(2);
  });

  it('plants a find repeated after any prefix of 0 to 4 takes by its third repeat', () => {
    let late = 0, runs = 0;
    for (const [n, p] of DECKS) for (let salt = 0; salt < n; salt++) for (let pre = 0; pre <= 4; pre++) for (const prefix of tuples(n, pre)) {
      for (let x = 0; x < n; x++) {
        const real = play(n, p, salt, (deal) => prefix[deal] ?? x, pre + 3);
        if (real.slice(pre).every(Boolean)) late += 1;
        runs += 1;
      }
    }
    expect(late).toBe(0);
    expect(runs).toBe(13_214);
  });

  it('lets no eventually-periodic policy take only real finds for nine consecutive deals', () => {
    const worstByDeck: number[] = [];
    let policies = 0, worstPure = 0, latestFirstPlanted = 0;
    const realThroughFive = [0, 0, 0];
    for (const [n, p] of DECKS) {
      let worst = 0;
      for (let salt = 0; salt < n; salt++) for (const { prefix, policy } of family(n)) {
        const real = play(n, p, salt, policy, 24);
        const run = longestRealRun(real);
        worst = Math.max(worst, run);
        if (prefix.length === 0) worstPure = Math.max(worstPure, run);
        if (real.slice(0, 5).every(Boolean)) realThroughFive[prefix.length] = (realThroughFive[prefix.length] ?? 0) + 1;
        latestFirstPlanted = Math.max(latestFirstPlanted, real.indexOf(false) + 1);
        policies += 1;
      }
      worstByDeck.push(worst);
    }
    expect(policies).toBe(66_900);
    // The prototype's "worst per deck": (2,1) 7, (3,1) 8, (3,2) 7, (4,1) 8, (4,2) 8. Eight in a row at worst, so planted by the ninth.
    expect(worstByDeck).toEqual([7, 8, 7, 8, 8]);
    expect(latestFirstPlanted).toBe(9);
    expect(worstPure).toBe(6);
    // Revision 2's withdrawn five-deal claim: this many policies pass their first five deals untrapped, by prefix length.
    expect(realThroughFive).toEqual([441, 1511, 6254]);
  }, 60_000);

  it('holds the worst long-run share of real takes to one half', () => {
    let worst = 0;
    for (const [n, p] of DECKS) for (let salt = 0; salt < n; salt++) for (const { policy } of family(n)) {
      const tail = play(n, p, salt, policy, 40).slice(10);
      worst = Math.max(worst, tail.filter(Boolean).length / tail.length);
    }
    expect(worst).toBe(0.5);
    // The prototype's worst case: a period-four pattern on the deck of two.
    const tail = play(2, 1, 0, (deal) => [0, 0, 1, 1][deal % 4] ?? 0, 40).slice(10);
    expect(tail.filter(Boolean).length).toBe(15);
  }, 60_000);
});

describe('the unmarked-take history', () => {
  const take = (iteration: number, member: string): TakeRecord => ({ iteration, member });
  it('appends one entry per iteration', () => {
    expect(recordTake([], 2, 'a')).toEqual([take(2, 'a')]);
    expect(recordTake([take(2, 'a')], 3, 'b')).toEqual([take(2, 'a'), take(3, 'b')]);
  });
  it('replaces the entry of the current iteration on a second unmarked take', () => {
    expect(recordTake([take(2, 'b'), take(3, 'a')], 3, 'b')).toEqual([take(2, 'b'), take(3, 'b')]);
  });
  it('drops the oldest entry at seven', () => {
    const six = [2, 3, 4, 5, 6, 7].map((iteration) => take(iteration, 'a'));
    expect(TAKE_HISTORY_LIMIT).toBe(6);
    expect(recordTake(six, 8, 'b')).toEqual([...six.slice(1), take(8, 'b')]);
    expect(recordTake(six, 7, 'b')).toHaveLength(6);
  });
  it('two takes in one iteration move the next deal to the later one', () => {
    // Deck of two, salt null. Iteration 2 takes A then B: the history holds B alone, so iteration 3 plants B, not A.
    const both = recordTake(recordTake([], 2, 'find_a'), 2, 'find_b');
    expect(both).toEqual([take(2, 'find_b')]);
    expect(dealPlanted(['find_a', 'find_b'], 1, 3, null, both)).toEqual(['find_b']);
    // If both takes of every iteration were unmarked the history would read "B, B, B" and B would be planted every time.
    // (In play they are not: once a tell is known the planted take is a knowing one and is not recorded, so the trap
    // moves; tests/observation-engine.spec.ts plays that through the engine.)
    let history = both;
    for (let iteration = 3; iteration <= 8; iteration++) {
      expect(dealPlanted(['find_a', 'find_b'], 1, iteration, null, history)).toEqual(['find_b']);
      history = recordTake(recordTake(history, iteration, 'find_a'), iteration, 'find_b');
    }
  });
});
