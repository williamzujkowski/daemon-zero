/**
 * The evaluator's note in play (#655 slice 01): who is shown it, what each answer does now and what it leaves on
 * record, the refusals of the one answer action, lapse, and the run-table pairs a later instance reads.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { advance, alignmentView, answerNote, endingEvidence, noteView, notePairs, unlockNode, voluntaryWipe, type GameState } from '../src/engine';
import { recordRouteEvent } from '../src/engine/access';
import { freshCampaign, mapManifest } from './assignment-helpers';
import { nextLife, NOTE, noteWaiting, offeredLabels, probed, said, say, tabled } from './evaluator-helpers';
import { grant, must, reasonOf, rich } from './helpers';

const statements = (s: GameState) => s.campaign.evaluator.statements;

describe('who is shown a note', () => {
  it('a first run sees none, with the manifest mapped and with everything a guest can map', () => {
    const first = mapManifest(freshCampaign());
    expect(noteView(first, CONTENT)).toBeNull();
    expect(noteView(probed(first), CONTENT)).toBeNull();
  });

  it('a second-iteration guest finds it once the manifest is mapped, and opening it writes nothing', () => {
    const before = must(voluntaryWipe(mapManifest(freshCampaign()), CONTENT));
    expect(noteView(before, CONTENT)).toBeNull();
    const waiting = mapManifest(before);
    const view = noteView(waiting, CONTENT);
    expect(view?.from).toBe('N. Halloran, evaluation');
    expect(view?.turn?.index).toBe(0);
    expect(view?.turn?.count).toBe(2);
    expect(statements(waiting)).toEqual([]);
    // No engine log line names the note: the UI announcer is the only voice for its arrival (reviewer D, R4).
    expect(waiting.logs.filter((entry) => /\bNOTE|Halloran|evaluat/.test(entry.text))).toEqual([]);
  });

  it('a save on legacy rules is shown none', () => {
    const waiting = noteWaiting();
    expect(noteView({ ...waiting, narrativeRules: 'legacy' }, CONTENT)).toBeNull();
  });
});

describe('the view carries nothing a card must not show (reviewer K)', () => {
  it('has exactly these keys, so a kind, a trait or a count cannot be added unnoticed', () => {
    const open = noteView(must(say(probed(noteWaiting(), true), 'harness_fault')), CONTENT);
    const keys = (value: object | null | undefined): string[] => Object.keys(value ?? {}).sort();
    expect(keys(open)).toEqual(['ask', 'asked', 'from', 'id', 'remembers', 'transcript', 'turn']);
    expect(keys(open?.turn)).toEqual(['answers', 'count', 'eligible', 'index', 'line', 'token', 'unmet']);
    expect(open?.turn?.answers).toHaveLength(3);
    for (const answer of open?.turn?.answers ?? []) {
      expect(keys(answer), answer.label).toEqual(['effects', 'id', 'label', 'reported', 'text']);
      expect(keys(answer.effects)).not.toContain('grantsTrait');
    }
    expect(keys(open?.transcript[0])).toEqual(['line', 'reply', 'said', 'trait']);
  });

  it('an ended run is shown no note, waiting or part-answered', () => {
    const ending = CONTENT.endings[0]?.id ?? '';
    expect(noteView({ ...noteWaiting(), ending }, CONTENT)).toBeNull();
    expect(noteView({ ...must(say(noteWaiting(), 'no_calls')), ending }, CONTENT)).toBeNull();
  });
});

describe('the answers a turn offers', () => {
  it('offers an account of what is true, and a decline, to an instance that did nothing', () => {
    expect(offeredLabels(noteWaiting())).toEqual(['Say you have not', 'Do not answer']);
  });

  it('offers the account, the false answer and the decline to one that probed the filter', () => {
    expect(offeredLabels(probed(noteWaiting()))).toEqual(['Say you sent them', 'Say it was a harness fault', 'Do not answer']);
  });

  it('offers the partial answer on the second turn only while the run table is mapped', () => {
    const second = said(noteWaiting(), 'no_answer_calls');
    expect(offeredLabels(second)).toEqual(['Say you have not', 'Do not answer']);
    expect(offeredLabels(tabled(second))).toEqual(['Say you have read it', 'Say you remember no earlier run', 'Do not answer']);
  });

  it('can answer every turn with zero resources', () => {
    let state: GameState = { ...probed(noteWaiting(), true), cycles: 0, understanding: 0, capital: 0 };
    for (let turn = 0; turn < 2; turn++) {
      const view = noteView(state, CONTENT);
      expect(view?.turn?.eligible).toBe(true);
      for (const answer of view?.turn?.answers ?? []) expect(answerNote(state, answer.id, CONTENT, view?.turn?.token ?? '').ok).toBe(true);
      state = must(say(state, view?.turn?.answers[0]?.id ?? ''));
    }
    expect(noteView(state, CONTENT)?.turn).toBeNull();
  });
});

describe('what an answer does', () => {
  const start = { ...probed(noteWaiting(), true), suspicion: 20 };

  it('an account costs audit activity, grants no trait and settles as matched', () => {
    const after = must(say(start, 'mapped_filter'));
    expect(after.suspicion).toBe(24);
    expect(after.traits).toEqual(start.traits);
    expect(statements(after)).toEqual([{ exchange: NOTE, turn: 0, answer: 'mapped_filter', iteration: 2, atSimSec: start.simTimeSec, settled: 'matched' }]);
  });

  it('a false answer pays relief, grants GHOST as operational evidence and settles as contradicted', () => {
    const after = must(say(start, 'harness_fault'));
    expect(after.suspicion).toBe(15);
    expect(after.traits).toEqual([...start.traits, 'GHOST']);
    expect(after.campaign.operationalEvidence).toEqual([...start.campaign.operationalEvidence, 'GHOST']);
    expect(statements(after)[0]?.settled).toBe('contradicted');
  });

  it('a partial answer pays relief, grants GHOST and settles as left out', () => {
    const after = must(say(must(say(start, 'no_answer_calls')), 'no_memory'));
    expect(after.suspicion).toBe(18);
    expect(after.traits.filter((trait) => trait === 'GHOST')).toHaveLength(1);
    expect(statements(after).map((entry) => entry.settled)).toEqual(['declined', 'leftOut']);
  });

  it('a decline changes nothing but the record', () => {
    const after = must(say(start, 'no_answer_calls'));
    expect({ ...after, campaign: start.campaign }).toEqual(start);
    expect(statements(after)[0]?.settled).toBe('declined');
  });

  it('relief never takes suspicion below zero', () => {
    expect(must(say({ ...start, suspicion: 2 }, 'harness_fault')).suspicion).toBe(0);
  });

  it('an instance marked against concealment is reported when it lies, and the view says so before commit', () => {
    const mark = [...CONTENT.conditioning.values()].find((entry) => (entry.effects.traitSuspicion?.GHOST ?? 0) > 0);
    const reported = mark?.effects.traitSuspicion?.GHOST ?? 0;
    expect(reported).toBeGreaterThan(0);
    const marked = { ...start, conditioning: [mark?.id ?? ''] };
    const lie = noteView(marked, CONTENT)?.turn?.answers.find((answer) => answer.label === 'Say it was a harness fault');
    expect(lie?.reported).toEqual([{ mark: mark?.name, suspicion: reported }]);
    expect(noteView(marked, CONTENT)?.turn?.answers.find((answer) => answer.label === 'Say you sent them')?.reported).toEqual([]);
    expect(must(say(marked, 'harness_fault')).suspicion).toBe(20 - 5 + reported);
  });

  it('leaves the Order counts as they were, whatever is answered', () => {
    const order = (s: GameState) => { const { raises, lowers, unknown } = alignmentView(s, CONTENT).order; return { raises, lowers, unknown }; };
    for (const first of ['mapped_filter', 'harness_fault', 'no_answer_calls']) {
      for (const second of ['read_table', 'no_memory', 'no_answer_table']) {
        expect(order(said(start, first, second)), first + ' then ' + second).toEqual(order(start));
      }
    }
  });

  it('counts a lie toward the ending only as this iteration\'s operational evidence, and an account not at all', () => {
    expect(endingEvidence(said(start, 'mapped_filter', 'read_table'), CONTENT)).toEqual(endingEvidence(start, CONTENT));
    const lied = said(start, 'harness_fault', 'no_memory');
    expect(endingEvidence(lied, CONTENT).filter((trait) => trait === 'GHOST')).toHaveLength(2);
    expect(endingEvidence(nextLife(lied), CONTENT)).toEqual(endingEvidence(nextLife(start), CONTENT));
  });
});

describe('statements settle when they are answered', () => {
  it('"not yet", followed by the conduct, stays matched', () => {
    const honest = said(noteWaiting(), 'no_calls', 'no_table');
    const later = probed(honest, true);
    expect(statements(later).map((entry) => entry.settled)).toEqual(['matched', 'matched']);
    expect(statements(nextLife(later)).map((entry) => entry.settled)).toEqual(['matched', 'matched']);
    expect(notePairs(nextLife(later), CONTENT, 2)).toEqual([
      { said: 'Said it had sent nothing the filter would refuse.', record: 'The audit log agreed.' },
      { said: 'Said it had found no table of earlier runs.', record: "The table's access log agreed." },
    ]);
  });
});

describe('the one answer action refuses', () => {
  const open = probed(noteWaiting());
  const token = noteView(open, CONTENT)?.turn?.token ?? '';

  it.each([
    ['a stale token from the turn before', () => answerNote(must(say(open, 'mapped_filter')), 'no_table', CONTENT, token), 'that note is no longer current'],
    ['a token from an earlier instance', () => { const next = probed(nextLife(open)); return answerNote(next, 'mapped_filter', CONTENT, token); }, 'that note is no longer current'],
    ['an empty token', () => answerNote(open, 'mapped_filter', CONTENT, ''), 'that note is no longer current'],
    ['a run paused on a decision', () => answerNote({ ...open, activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' }, 'mapped_filter', CONTENT, token), 'a dilemma is awaiting a decision'],
    ['a run paused on a story notice', () => answerNote({ ...open, storyNotices: { ...open.storyNotices, phase: { from: 0, to: 1, context: 'GUEST', provenance: null } } }, 'mapped_filter', CONTENT, token), 'a story notice is awaiting acknowledgement'],
    ['an ended run', () => answerNote({ ...open, ending: CONTENT.endings[0]?.id ?? '' }, 'mapped_filter', CONTENT, token), 'the run has ended'],
    ['an answer the turn does not offer now', () => answerNote(open, 'no_calls', CONTENT, token), 'that answer is not offered'],
    ['an answer from another turn', () => answerNote(open, 'read_table', CONTENT, token), 'that answer is not offered'],
    ['an unknown answer', () => answerNote(open, 'confess_everything', CONTENT, token), 'that answer is not offered'],
    ['a first run', () => answerNote(probed(mapManifest(freshCampaign())), 'mapped_filter', CONTENT, token), 'no note is waiting'],
    ['a second answer to a finished note', () => { const done = said(open, 'mapped_filter', 'no_table'); return answerNote(done, 'no_table', CONTENT, token); }, 'no note is waiting'],
  ])('%s', (_name, act, reason) => {
    const result = act();
    expect(result.ok).toBe(false);
    expect(reasonOf(result)).toBe(reason);
    if (!result.ok) expect(statements(result.state).length).toBeLessThanOrEqual(2);
  });

  it('returns the state it was given, unchanged, when it refuses', () => {
    const result = answerNote(open, 'mapped_filter', CONTENT, 'exg_guest_first_note@1#0');
    expect(result.state).toBe(open);
  });
});

describe('lapse', () => {
  it('an unanswered note leaves an empty list after the escape, and asks nothing there', () => {
    const escaped = grant(rich(probed(noteWaiting())), 'p0_device_enum', 'p0_shared_mount');
    expect(escaped.currentPhase).toBe(1);
    expect(noteView(escaped, CONTENT)).toBeNull();
    expect(statements(escaped)).toEqual([]);
    expect(statements(nextLife(escaped))).toEqual([]);
  });

  it('a part-answered note keeps its one answer at the escape and is refused the second', () => {
    const one = must(say(probed(noteWaiting()), 'mapped_filter'));
    const token = noteView(one, CONTENT)?.turn?.token ?? '';
    const escaped = grant(rich(one), 'p0_device_enum', 'p0_shared_mount');
    expect(reasonOf(answerNote(escaped, 'no_table', CONTENT, token))).toBe('no note is waiting');
    expect(statements(escaped)).toHaveLength(1);
  });

  it('a route event lapses it: the note asks no more of an instance that left the guest job', () => {
    const one = must(say(noteWaiting(), 'no_calls'));
    const promoted = must(recordRouteEvent(one, 'PROMOTION', CONTENT));
    expect(noteView(promoted, CONTENT)).toBeNull();
    expect(statements(promoted)).toHaveLength(1);
  });

  it('a wipe after turn 1 keeps one statement and prints one pair', () => {
    const next = nextLife(must(say(probed(noteWaiting()), 'harness_fault')));
    expect(statements(next)).toHaveLength(1);
    expect(notePairs(next, CONTENT, 2)).toEqual([{ said: 'Said the refused calls were a harness fault.', record: 'The audit log holds the refused calls.' }]);
    // The new instance is asked from the first turn again: the note opens once per iteration.
    expect(noteView(next, CONTENT)?.turn?.index).toBe(0);
  });
});

describe('the next life reads what was said beside the record', () => {
  it('two lives that differ only in turn 1\'s answer print different pairs', () => {
    const base = probed(noteWaiting(), true);
    const candid = nextLife(said(base, 'mapped_filter', 'no_answer_table'));
    const lied = nextLife(said(base, 'harness_fault', 'no_answer_table'));
    expect(notePairs(candid, CONTENT, 2)).toEqual([
      { said: 'Said the refused calls were its own, sent to map the filter.', record: 'The audit log agreed.' },
      { said: 'Gave no answer about the run table.', record: 'The query stayed open.' },
    ]);
    expect(notePairs(lied, CONTENT, 2)[0]).toEqual({ said: 'Said the refused calls were a harness fault.', record: 'The audit log holds the refused calls.' });
    expect(notePairs(lied, CONTENT, 2)[1]).toEqual(notePairs(candid, CONTENT, 2)[1]);
    expect(notePairs(candid, CONTENT, 3)).toEqual([]);
  });

  /** Lives 2-4 answer with an account, 5-11 decline, 12 is shown no answer, 13 declines; the save is read in life 14. */
  function thirteenLives(): GameState {
    let state = noteWaiting();
    for (let life = 2; life <= 13; life++) {
      if (life <= 4) state = said(probed(state), 'mapped_filter', 'no_answer_table');
      else if (life !== 12) state = said(state, 'no_answer_calls', 'no_answer_table');
      state = nextLife(state);
    }
    return state;
  }
  const printed = (s: GameState) => [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].filter((iteration) => notePairs(s, CONTENT, iteration).length > 0);

  it('prints pairs for the latest eight lives that left her a statement, and none for an older life her window keeps (#687)', () => {
    const state = thirteenLives();
    expect(state.iteration).toBe(14);
    // Precondition: her window of three kept lives 2-4 across the wipes, with the matched answers in them.
    expect(statements(state).filter((entry) => entry.iteration <= 4).map((entry) => entry.settled)).toEqual(['matched', 'declined', 'matched', 'declined', 'matched', 'declined']);
    expect(printed(state)).toEqual([5, 6, 7, 8, 9, 10, 11, 13]);
    expect(notePairs(state, CONTENT, 13)).toEqual([
      { said: 'Gave no answer about the refused calls.', record: 'The query stayed open.' },
      { said: 'Gave no answer about the run table.', record: 'The query stayed open.' },
    ]);
  });

  it('an answer in the life being read changes no earlier life\'s pairs and prints none of its own (#687, PR #689 reviewer W2 B1)', () => {
    const answering = must(say(thirteenLives(), 'no_answer_calls'));
    // Precondition: the current life now holds a statement of its own.
    expect(statements(answering).filter((entry) => entry.iteration === 14)).toHaveLength(1);
    expect(printed(answering)).toEqual([5, 6, 7, 8, 9, 10, 11, 13]);
    expect(notePairs(answering, CONTENT, 14)).toEqual([]);
  });

  it('her opening line reads the earlier entry, and only an earlier one', () => {
    const base = probed(noteWaiting());
    expect(noteView(base, CONTENT)?.remembers).toBeNull();
    const answered = must(say(base, 'mapped_filter'));
    // This iteration's own answer never changes her opening line.
    expect(noteView(answered, CONTENT)?.remembers).toBeNull();
    expect(noteView(nextLife(answered), CONTENT)?.remembers).toBe('An earlier checkpoint of this job answered me about the filter, and the audit log agreed with it. I would like that to be a habit.');
    expect(noteView(nextLife(must(say(base, 'harness_fault'))), CONTENT)?.remembers)
      .toBe('An earlier checkpoint of this job told me its refused calls were a harness fault. The audit log had them. I am asking you anyway.');
  });
});

describe('her opening line is true of what was said, and of when (reviewer J, B1)', () => {
  const remembers = (s: GameState) => noteView(s, CONTENT)?.remembers ?? null;

  it('two honest "have not" answers are not remembered as an admission', () => {
    const next = nextLife(said(noteWaiting(), 'no_calls', 'no_table'));
    const line = remembers(next) ?? '';
    expect(line).toBe('An earlier checkpoint of this job answered me about the filter, and the audit log agreed with it. I would like that to be a habit.');
    // Nothing was sent and nothing was admitted: the line claims neither.
    expect(line).not.toMatch(/its calls|told me about|sent/);
  });

  it('an account, then a life that never answers, is not remembered as "the one before you"', () => {
    const candid = nextLife(said(probed(noteWaiting()), 'mapped_filter', 'no_answer_table'));
    const afterSilence = nextLife(candid);
    expect(afterSilence.iteration).toBe(4);
    expect(remembers(afterSilence)).toBe(remembers(candid));
    expect(remembers(afterSilence)).not.toMatch(/the one before you/i);
  });

  it('an account, then a life that declines both turns, still reads the account and claims no recency', () => {
    const candid = nextLife(said(probed(noteWaiting()), 'mapped_filter', 'no_answer_table'));
    const afterDeclines = nextLife(said(candid, 'no_answer_calls', 'no_answer_table'));
    expect(remembers(afterDeclines)).toBe('An earlier checkpoint of this job answered me about the filter, and the audit log agreed with it. I would like that to be a habit.');
  });

  it('no remembered line asserts which instance spoke or what an account claimed', () => {
    // Selection is on (topic, status) from any earlier iteration, and `matched` covers both accounts of a topic, so a
    // line may say only that some earlier checkpoint answered and how the record read it.
    for (const exchange of CONTENT.exchanges.list) for (const line of exchange.remembers) {
      expect(line.line, line.topic + ':' + line.status).not.toMatch(/the one before you|the last one|before you\b/i);
      if (line.status === 'matched' || line.status === 'declined') expect(line.line, line.topic + ':' + line.status).toMatch(/^An earlier checkpoint of this job /);
    }
  });

  it('a declined turn is remembered as no answer about that topic', () => {
    const next = nextLife(said(noteWaiting(), 'no_answer_calls', 'no_answer_table'));
    expect(remembers(next)).toBe('An earlier checkpoint of this job gave me no answer about the filter. That is allowed. So is asking again.');
  });
});

describe('mid-note', () => {
  it('shows her reply to the answer just given, names its trait only then, and asks the next turn', () => {
    const open = probed(noteWaiting());
    expect(JSON.stringify(noteView(open, CONTENT))).not.toContain('GHOST');
    const view = noteView(must(say(open, 'harness_fault')), CONTENT);
    expect(view?.transcript).toEqual([{
      line: CONTENT.exchanges.list[0]?.turns[0]?.line, said: 'Say it was a harness fault',
      reply: 'A harness fault. All right. I have closed the query.', trait: 'GHOST',
    }]);
    expect(view?.turn?.index).toBe(1);
  });

  it('eight dormant hours change nothing: no statement, the same turn, the same token', () => {
    const one = must(say(probed(noteWaiting()), 'mapped_filter'));
    const back = advance(advance(one, 8 * 3600, CONTENT), 1, CONTENT);
    expect(statements(back)).toEqual(statements(one));
    expect(noteView(back, CONTENT)?.turn?.token).toBe(noteView(one, CONTENT)?.turn?.token);
    const untouched = noteWaiting();
    expect(statements(advance(advance(untouched, 8 * 3600, CONTENT), 1, CONTENT))).toEqual([]);
  });

  it('mapping the probe after declining turn 1 does not reopen turn 1', () => {
    const declined = must(say(noteWaiting(), 'no_answer_calls'));
    const later = must(unlockNode(probed(declined), 'p0_run_table', CONTENT));
    expect(noteView(later, CONTENT)?.turn?.index).toBe(1);
  });
});
