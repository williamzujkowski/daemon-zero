/**
 * Her weight (#655 slice 02, spec rule 6 as amended by reviewer N's S2-S4 and N1 and reviewer J's J1): the truth
 * table with every expected value written out by hand from the amended rule, then the shipped properties over
 * every sequence of up to four lives drawn from a small alphabet. Lives are built as saved statements, because the
 * weight is a pure query over them and nothing else.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { GameState, Statement } from '../src/engine';
import type { AnswerStatement } from '../src/engine/evaluatorState';
import { evaluatorWeight, type Weight } from '../src/engine/evaluatorWeight';
import { NOTE, noteWaiting } from './evaluator-helpers';

/** Each letter by its position in the life: A against-interest match, M match, L left out, C contradicted, D declined. */
const TURN_ANSWERS: readonly Readonly<Record<string, string>>[] = [
  { A: 'mapped_filter', M: 'no_calls', C: 'harness_fault', D: 'no_answer_calls' },
  { A: 'read_table', M: 'no_table', L: 'no_memory', D: 'no_answer_table' },
];
const SETTLED: Readonly<Record<string, AnswerStatement['settled']>> = { A: 'matched', M: 'matched', L: 'leftOut', C: 'contradicted', D: 'declined' };

/** One life's statements: up to two answers in turn order, then `R` for an ask (refused; the status does not matter). */
function life(letters: string, iteration: number): Statement[] {
  const answers = letters.replace('R', '');
  const out: Statement[] = answers.split('').map((letter, turn) => {
    const answer = TURN_ANSWERS[turn]?.[letter];
    const settled = SETTLED[letter];
    if (answer === undefined || settled === undefined) throw new Error(`no answer "${letter}" on turn ${String(turn)}`);
    return { exchange: NOTE, turn, answer, iteration, atSimSec: iteration * 100, settled };
  });
  if (letters.includes('R')) out.push({ kind: 'request', exchange: NOTE, request: 'ask_close_ticket', iteration, atSimSec: iteration * 100, settled: 'refused' });
  return out;
}

const base = noteWaiting();

/** The state of the instance after `lives` (separated by ` / `; empty for a silent life), read from iteration 2 on. */
function after(lives: string): GameState {
  const list = lives === '' ? [] : lives.split(' / ').map((entry) => entry.trim());
  const statements = list.flatMap((letters, index) => life(letters, index + 2));
  return { ...base, iteration: list.length + 2, campaign: { ...base.campaign, evaluator: { statements } } };
}

const weight = (lives: string): Weight => evaluatorWeight(after(lives), CONTENT);

describe('the amended truth table (spec rule 6; S2, J1, N1)', () => {
  it.each([
    ['', 'checks'],
    ['AM', 'takes'],
    ['MM', 'checks'],
    // J1: the latest life that answered told her nothing that cost it.
    ['A / M', 'checks'],
    ['M / A', 'takes'],
    ['A', 'checks'],
    ['AD', 'checks'],
    ['AA', 'takes'],
    ['AL', 'checks'],
    // Reviewer Q's B1: an omission anywhere in the window stops "takes", even with the latest life candid at a cost.
    ['AM / AL', 'checks'],
    ['C', 'discounts'],
    ['C / AM / AM', 'discounts'],
    ['C / AM / AM / AM', 'takes'],
    ['AM / AM / AM / C', 'discounts'],
    ['DL / AM / AM / AM', 'takes'],
    // Option B item 4 (reviewer Q's Q4): a life whose only statements are left out does not age a contradiction out.
    ['C / DL / DL / DL', 'discounts'],
    ['C / ML / ML / ML', 'checks'],
    ['AM / DL', 'checks'],
    ['C / D / D / D', 'discounts'],
    ['C / AD / AD / AD', 'takes'],
    // N1: a decline-only or ask-only life never raises the weight and never clears a discount; it can lapse "takes".
    ['AM / D', 'checks'],
    ['AM / R', 'checks'],
    ['AM / DR', 'checks'],
    ['AMR', 'takes'],
    // S2: requests never enter the window.
    ['C / R / R / R', 'discounts'],
    ['C / DR / DR / DR', 'discounts'],
    // A silent life holds nothing, so it changes nothing.
    ['AM / ', 'takes'],
    ['C /  /  / ', 'discounts'],
  ])('%s reads %s', (lives, expected) => {
    expect(weight(lives)).toBe(expected);
  });

  it('reads earlier iterations only: what this instance says changes nothing until the next one', () => {
    const now = after('C');
    const lying = { ...now, campaign: { ...now.campaign, evaluator: { statements: [...now.campaign.evaluator.statements, ...life('AM', now.iteration)] } } };
    expect(evaluatorWeight(lying, CONTENT)).toBe('discounts');
    const candid = after('AM');
    const lied = { ...candid, campaign: { ...candid.campaign, evaluator: { statements: [...candid.campaign.evaluator.statements, ...life('C', candid.iteration)] } } };
    expect(evaluatorWeight(lied, CONTENT)).toBe('takes');
  });

  it('reads its thresholds from content', () => {
    expect(CONTENT.exchanges.weight).toEqual({ window: 3, matched: 2, againstInterest: 1 });
    const strict = { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight: { window: 3, matched: 3, againstInterest: 1 } } };
    expect(evaluatorWeight(after('AM'), strict)).toBe('checks');
    // Reviewer Q's B1: the window's own against-interest count, which J1 alone cannot stand in for at 2.
    const costly = { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight: { window: 3, matched: 2, againstInterest: 2 } } };
    expect(evaluatorWeight(after('AM'), costly)).toBe('checks');
    expect(evaluatorWeight(after('M / AM'), costly)).toBe('checks');
    expect(evaluatorWeight(after('AA'), costly)).toBe('takes');
    expect(evaluatorWeight(after('A / AM'), costly)).toBe('takes');
    const short = { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight: { window: 1, matched: 2, againstInterest: 1 } } };
    expect(evaluatorWeight(after('C / AM'), short)).toBe('takes');
  });
});

describe('the shipped properties over every sequence of up to four lives (N1)', () => {
  const ALPHABET = ['', 'D', 'R', 'DR', 'A', 'M', 'AM', 'MM', 'DL', 'C', 'AD', 'AL', 'AMR', 'MMR', 'ML'];
  const RANK: Readonly<Record<Weight, number>> = { discounts: 0, checks: 1, takes: 2 };
  const sequences: string[][] = [[]];
  for (let length = 1; length <= 4; length++) {
    for (const prefix of sequences.filter((sequence) => sequence.length === length - 1)) for (const next of ALPHABET) sequences.push([...prefix, next]);
  }
  const read = (sequence: readonly string[]): Weight => weight(sequence.join(' / '));

  it('enumerates the sequences it claims to', () => {
    expect(sequences).toHaveLength(1 + 15 + 15 ** 2 + 15 ** 3 + 15 ** 4);
  });

  it('a silent life changes nothing; a decline-only, ask-only or left-out-only life never raises the weight and never clears a discount', () => {
    const broken: string[] = [];
    for (const sequence of sequences.filter((entry) => entry.length < 4)) {
      const before = read(sequence);
      if (read([...sequence, '']) !== before) broken.push(`${sequence.join(' / ')} then silence`);
      for (const quiet of ['D', 'R', 'DR', 'DL', 'DLR']) {
        const later = read([...sequence, quiet]);
        if (RANK[later] > RANK[before]) broken.push(`${sequence.join(' / ')} then ${quiet} raised it`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('never takes without an against-interest match in the latest life that held a statement', () => {
    const broken = sequences.filter((sequence) => {
      const holding = sequence.filter((entry) => entry !== '');
      return read(sequence) === 'takes' && !(holding.at(-1) ?? '').includes('A');
    });
    expect(broken).toEqual([]);
  });

  it('never takes on matched-only lives, and three later candid lives always clear a discount', () => {
    const plain = sequences.filter((sequence) => sequence.every((entry) => !/[ACL]/.test(entry)));
    expect(plain.filter((sequence) => read(sequence) === 'takes')).toEqual([]);
    const stuck = sequences.filter((sequence) => sequence.length <= 2 && read([...sequence, 'AM', 'AM', 'AM']) !== 'takes');
    expect(stuck).toEqual([]);
  });
});
