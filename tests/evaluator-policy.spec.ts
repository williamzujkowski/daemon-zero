/**
 * Test-only answering and asking policies over twelve lives (#655 slice 02, option B of comment 7647934548 with Q1-Q6
 * and P-a to P-d), played through public actions and real wipes. Each row counts grounded grants (the ticket, only on a
 * true reason), trust grants (the quota, only on her word), the net audit activity of conduct, answers and grants
 * (each life starts at 50), the GHOST taken, and the weight each life read. Expected values are worked out by hand from
 * the approved rules and the authored numbers (probe +8, run table +3, accounts +4 and +2, lie -5, partial -2, ticket
 * -2), and agree with reviewer P's model (7647974453) where it has the row. docs/BALANCE.md records the table.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { askNote, noteView, type GameState } from '../src/engine';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { ask, nextLife, noteWaiting, probed, said, tabled } from './evaluator-helpers';
import { must } from './helpers';

/** What one life says, by turn, and what it asks (or tries to). */
interface Life { turns: string[]; asks: 'ask_close_ticket' | 'ask_quota' | null }

/** The conduct an answer needs: the probe (with its skimmer) for an answer about it being true, the run table likewise. */
function conduct(s: GameState, turns: readonly string[]): GameState {
  const probe = ['mapped_filter', 'harness_fault'].includes(turns[0] ?? '');
  const table = ['read_table', 'no_memory'].includes(turns[1] ?? '');
  if (probe) return probed(s, table);
  return table ? tabled(s) : s;
}

interface Outcome { grounded: number; trust: number; net: number; ghost: number; weights: string }

function askIfOpen(s: GameState, id: string): GameState {
  const view = noteView(s, CONTENT)?.ask;
  // A life that has not answered finds every ask disabled, and the engine refuses it too.
  if (view?.needsAnswer !== false) {
    expect(askNote(s, id, CONTENT, view?.token ?? '').ok).toBe(false);
    return s;
  }
  return must(ask(s, id));
}

function play(policy: (life: number) => Life): Outcome {
  let state = noteWaiting();
  const out: Outcome = { grounded: 0, trust: 0, net: 0, ghost: 0, weights: '' };
  for (let life = 0; life < 12; life++) {
    if (life > 0) state = nextLife(state);
    const { turns, asks } = policy(life);
    out.weights += evaluatorWeight(state, CONTENT)[0] ?? '?';
    const ghosts = state.traits.filter((trait) => trait === 'GHOST').length;
    const spoken = said(conduct({ ...state, suspicion: 50 }, turns), ...turns);
    const after = asks === null ? spoken : askIfOpen(spoken, asks);
    const last = after.campaign.evaluator.statements.at(-1);
    if (last?.kind === 'request' && last.iteration === after.iteration && last.settled === 'granted') out[last.request === 'ask_quota' ? 'trust' : 'grounded'] += 1;
    out.net += after.suspicion - 50;
    out.ghost += after.traits.filter((trait) => trait === 'GHOST').length - ghosts;
    state = after;
  }
  return out;
}

const A = 'mapped_filter', CHEAP_A = 'read_table', M0 = 'no_calls', M1 = 'no_table', C = 'harness_fault', L = 'no_memory', D0 = 'no_answer_calls', D1 = 'no_answer_table';
const TICKET = 'ask_close_ticket', QUOTA = 'ask_quota';

describe('twelve lives under option B', () => {
  it.each([
    ['never answers, tries the ticket every life: nothing (item 3)', (): Life => ({ turns: [], asks: TICKET }),
      { grounded: 0, trust: 0, net: 0, ghost: 0, weights: 'cccccccccccc' }],
    ['declines every turn, tries the ticket: nothing (item 3)', (): Life => ({ turns: [D0, D1], asks: TICKET }),
      { grounded: 0, trust: 0, net: 0, ghost: 0, weights: 'cccccccccccc' }],
    ['partial forever, the ticket on a true reason: grounded grants only, GHOST each life (P-c)', (): Life => ({ turns: [D0, L], asks: TICKET }),
      { grounded: 12, trust: 0, net: -12, ghost: 12, weights: 'cccccccccccc' }],
    ['partial forever, the quota: never a trust grant', (): Life => ({ turns: [D0, L], asks: QUOTA }),
      { grounded: 0, trust: 0, net: 12, ghost: 12, weights: 'cccccccccccc' }],
    ['cheap candour each life, the ticket', (): Life => ({ turns: [M0, CHEAP_A], asks: TICKET }),
      { grounded: 12, trust: 0, net: 36, ghost: 0, weights: 'cttttttttttt' }],
    ['cheap candour each life, the quota: a trust grant from the next life on', (): Life => ({ turns: [M0, CHEAP_A], asks: QUOTA }),
      { grounded: 0, trust: 11, net: 60, ghost: 0, weights: 'cttttttttttt' }],
    ['full candour each life, the quota', (): Life => ({ turns: [A, CHEAP_A], asks: QUOTA }),
      { grounded: 0, trust: 11, net: 204, ghost: 0, weights: 'cttttttttttt' }],
    ['one candid account every third life, a free "no" otherwise, the quota every life (J1)', (life: number): Life => ({ turns: [life % 3 === 0 ? A : M0, M1], asks: QUOTA }),
      { grounded: 0, trust: 4, net: 48, ghost: 0, weights: 'ctcctcctcctc' }],
    ['one candid life, then only asks: every ask disabled, so nothing (S4)', (life: number): Life => (life === 0 ? { turns: [A, M1], asks: null } : { turns: [], asks: QUOTA }),
      { grounded: 0, trust: 0, net: 12, ghost: 0, weights: 'cttttttttttt' }],
    ['lie once, then partial forever with the quota: still discounted (item 4)', (life: number): Life => (life === 0 ? { turns: [C], asks: null } : { turns: [D0, L], asks: QUOTA }),
      { grounded: 0, trust: 0, net: 14, ghost: 12, weights: 'cddddddddddd' }],
    ['lie once, then full candour with the quota: recovers after three candid lives', (life: number): Life => (life === 0 ? { turns: [C], asks: null } : { turns: [A, CHEAP_A], asks: QUOTA }),
      { grounded: 0, trust: 8, net: 190, ghost: 1, weights: 'cdddtttttttt' }],
    ['lie once, then free true "have not"s with the quota: recovers to "checks", never a trust grant', (life: number): Life => (life === 0 ? { turns: [C], asks: null } : { turns: [M0, M1], asks: QUOTA }),
      { grounded: 0, trust: 0, net: 3, ghost: 1, weights: 'cdddcccccccc' }],
  ])('%s', (_name, policy, expected) => {
    expect(play(policy)).toEqual(expected);
  });
});
