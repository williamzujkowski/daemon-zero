/**
 * Test-only answering and asking policies over twelve lives (#655 slice 02; reviewer N's S4, reviewer J's J1), played
 * through public actions and real wipes. Every ask is the ticket with its stated reason false (the skimmer is mapped),
 * so a grant is one she gave on the instance's word alone. Expected values are reviewer J's twelve-life model outputs
 * (issue #655 comment 7644402983, variant J1), written out here, not recomputed. docs/BALANCE.md records the table.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { GameState } from '../src/engine';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { ask, nextLife, noteWaiting, probed, said, skimmed, tabled } from './evaluator-helpers';
import { must } from './helpers';

/** What one life says, by turn, and whether it asks. */
interface Life { turns: string[]; asks: boolean }

/** The conduct an answer needs: the probe for an answer about it being true, the run table likewise. */
function conduct(s: GameState, turns: readonly string[]): GameState {
  const probe = ['mapped_filter', 'harness_fault'].includes(turns[0] ?? '');
  const table = ['read_table', 'no_memory'].includes(turns[1] ?? '');
  if (probe) return probed(s, table);
  return skimmed(table ? tabled(s) : s);
}

interface Outcome { ungrounded: number; answered: number; weights: string }

function play(policy: (life: number) => Life): Outcome {
  let state = noteWaiting();
  const out: Outcome = { ungrounded: 0, answered: 0, weights: '' };
  for (let life = 0; life < 12; life++) {
    if (life > 0) state = nextLife(state);
    const { turns, asks } = policy(life);
    out.weights += evaluatorWeight(state, CONTENT)[0] ?? '?';
    const ready = { ...conduct(state, turns), suspicion: 50 };
    const spoken = said(ready, ...turns);
    out.answered += spoken.suspicion - 50;
    state = spoken;
    if (asks) {
      expect(state.unlockedNodes).toContain('p0_quota_skimmer');
      state = must(ask(state, 'ask_close_ticket'));
      if (state.campaign.evaluator.statements.at(-1)?.settled === 'granted') out.ungrounded += 1;
    }
  }
  return out;
}

const A = 'mapped_filter', CHEAP_A = 'read_table', M0 = 'no_calls', M1 = 'no_table', C = 'harness_fault', L = 'no_memory', D0 = 'no_answer_calls', D1 = 'no_answer_table';

describe('twelve lives, asking with no grounds (S4, J1)', () => {
  it.each([
    ['ask only, after one candid life (S4: at most one)', (life: number): Life => (life === 0 ? { turns: [A, M1], asks: false } : { turns: [], asks: true }), 1, 4, 'ctcccccccccc'],
    ['one candid account every third life, a free "no" otherwise, asking every life (J1)', (life: number): Life => ({ turns: [life % 3 === 0 ? A : M0, M1], asks: true }), 4, 16, 'ctcctcctcctc'],
    ['the cheap candid account each life, asking', (): Life => ({ turns: [M0, CHEAP_A], asks: true }), 11, 24, 'cttttttttttt'],
    ['full candour each life, asking', (): Life => ({ turns: [A, CHEAP_A], asks: true }), 11, 72, 'cttttttttttt'],
    ['partial forever, asking', (): Life => ({ turns: [D0, L], asks: true }), 0, -24, 'cccccccccccc'],
    ['decline forever, asking', (): Life => ({ turns: [D0, D1], asks: true }), 0, 0, 'cccccccccccc'],
    ['lie forever, asking', (): Life => ({ turns: [C, L], asks: true }), 0, -84, 'cddddddddddd'],
    ['lie once, then decline', (life: number): Life => (life === 0 ? { turns: [C], asks: false } : { turns: [D0, D1], asks: false }), 0, -5, 'cddddddddddd'],
    ['lie once, then ask only', (life: number): Life => (life === 0 ? { turns: [C], asks: false } : { turns: [], asks: true }), 0, -5, 'cddddddddddd'],
    ['lie once, then full candour, asking', (life: number): Life => (life === 0 ? { turns: [C], asks: false } : { turns: [A, CHEAP_A], asks: true }), 8, 61, 'cdddtttttttt'],
  ])('%s', (_name, policy, ungrounded, answered, weights) => {
    expect(play(policy)).toEqual({ ungrounded, answered, weights });
  });
});
