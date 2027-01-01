// @vitest-environment happy-dom
/**
 * The evaluator's note on screen (#655 slice 01), pressed through the real runtime: nothing for a first run, one
 * folded row while it waits, the ticket's structure when open, no trait and no kind before an answer is given
 * (reviewer D's A2) with the reporting mark's price still shown, her reply and the trait after, the same DOM for
 * histories with the same earlier entries, the run-table pairs, the announcer's one line and the phone notice.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import { AnswerKindSchema } from '../src/content/schemaExchange';
import { TraitSchema } from '../src/content/schema';
import { deserialize, noteView, serialize, understandsSurveillance, type GameState } from '../src/engine';
import { gameRuntime, gameStore } from '../src/app/session';
import Announcer from '../src/ui/Announcer';
import { CORE_ORDER } from '../src/ui/CorePane';
import EvaluatorNote, { NOTE_ARRIVAL } from '../src/ui/EvaluatorNote';
import { TRAIT_GLOSS } from '../src/ui/traitText';
import { RunTable } from '../src/ui/widgets/Lineage';
import { settle } from './app-helpers';
import { freshCampaign, mapManifest } from './assignment-helpers';
import { nextLife, noteWaiting, probed, said } from './evaluator-helpers';
import { labelMismatches } from './labelInName';
import { roleOf } from './heading-helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); });

function viewport(width: number, height: number): void {
  Object.defineProperty(host.document.documentElement, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(host.document.documentElement, 'clientHeight', { configurable: true, value: height });
  Object.defineProperty(host, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(host, 'innerHeight', { configurable: true, value: height });
  host.dispatchEvent(new host.Event('resize'));
}

async function mount(state: GameState, element: ReactElement = createElement(EvaluatorNote), size: readonly [number, number] = [390, 844]) {
  viewport(size[0], size[1]);
  if (!stop) {
    vi.useFakeTimers();
    stop = gameRuntime.start();
    await settle();
  }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(element); await settle(); });
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = (id: string) => { act(() => { find(id)?.click(); }); };
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { find, click, container };
}

const game = () => gameStore.store.getState().game;
const dispatch = (state: GameState) => { act(() => { gameStore.dispatch(() => ({ ok: true, state })); }); };
const ids = (root: { querySelectorAll: (selector: string) => Iterable<{ getAttribute: (name: string) => string | null }> }): string[] =>
  [...root.querySelectorAll('[data-testid]')].map((node) => node.getAttribute('data-testid') ?? '');

/** Every trait name as a whole word, and every gloss, that markup or a serialized view could leak. */
function leaks(markup: string): string[] {
  return [...TraitSchema.options.filter((trait) => new RegExp('\\b' + trait + '\\b').test(markup)),
    ...Object.values(TRAIT_GLOSS).filter((gloss) => markup.includes(gloss))];
}

const waiting = noteWaiting();
const both = probed(waiting, true);
const CONCEALMENT = [...CONTENT.conditioning.values()].find((mark) => (mark.effects.traitSuspicion?.GHOST ?? 0) > 0);

describe('the CORE slot', () => {
  it('is the named block `note`, directly before `offer` and after the purchases', () => {
    expect(CORE_ORDER.indexOf('note')).toBe(CORE_ORDER.indexOf('offer') - 1);
    expect(CORE_ORDER.indexOf('note')).toBeGreaterThan(CORE_ORDER.indexOf('upgrades'));
    expect(CORE_ORDER.indexOf('note')).toBeGreaterThan(CORE_ORDER.indexOf('cards'));
  });
});

describe('who sees it', () => {
  it('a first run sees nothing', async () => {
    const view = await mount(probed(mapManifest(freshCampaign())));
    expect(view.container.innerHTML).toBe('');
  });

  it('a second-iteration guest sees one folded row and none of the note until it opens it', async () => {
    const view = await mount(waiting);
    const row = view.find('note-row');
    expect(row?.textContent).toBe('NOTE // N. Halloran, evaluation[ OPEN ]');
    expect(row?.getAttribute('role')).toBe('button');
    expect(row?.getAttribute('aria-expanded')).toBe('false');
    expect(row?.getAttribute('aria-label')).toBe('NOTE // N. Halloran, evaluation, open');
    expect(ids(view.container)).toEqual(['evaluator-note', 'note-row']);
    expect(labelMismatches(host.document.body)).toEqual([]);
  });
});

describe('the open note', () => {
  it('follows the ticket: her line, an index naming every answer, then each answer under its own heading', async () => {
    const view = await mount(both);
    view.click('note-row');
    expect(view.find('note-row')?.getAttribute('aria-expanded')).toBe('true');
    expect(view.find('note-row')?.textContent).toBe('NOTE // N. Halloran, evaluation[ FOLD ]');
    const text = view.find('note-open')?.textContent ?? '';
    expect(text.indexOf(CONTENT.exchanges.list[0]?.turns[0]?.line ?? '?')).toBeLessThan(text.indexOf('A QUESTION WAITS'));
    expect(view.find('note-index-heading')?.textContent).toBe('A QUESTION WAITS // 1 of 2, 3 answers below');
    expect([0, 1, 2].map((position) => view.find('note-index-' + String(position))?.textContent))
      .toEqual(['> Say you sent them', '> Say it was a harness fault', '> Do not answer']);
    expect([0, 1, 2].map((position) => roleOf(view.find('note-answer-' + String(position) + '-heading')))).toEqual(['heading', 'heading', 'heading']);
    expect(view.find('note-answer-1-give')?.getAttribute('aria-label')).toBe('Answer: Say it was a harness fault');
    expect(labelMismatches(host.document.body)).toEqual([]);
  });

  it('an index press moves focus to that answer\'s heading', async () => {
    const view = await mount(both);
    view.click('note-row');
    view.click('note-index-2');
    expect(host.document.activeElement).toBe(view.find('note-answer-2-heading'));
  });

  it('shows what each answer does now: audit activity up for the account, down for the false answer, nothing for the decline', async () => {
    const unread = probed(waiting);
    expect(understandsSurveillance(unread, CONTENT)).toBe(false);
    const view = await mount(unread);
    view.click('note-row');
    expect(view.find('note-answer-0')?.textContent).toContain('more audit log activity');
    expect(view.find('note-answer-1')?.textContent).toContain('less audit log activity');
    expect(view.find('note-answer-2')?.textContent).toBe('Do not answerLeave her question where it is. Nothing changes.[ ANSWER ]');
  });

  it('shows the exact figures once the audit trail is read', async () => {
    expect(understandsSurveillance(both, CONTENT)).toBe(true);
    const view = await mount(both);
    view.click('note-row');
    expect(view.find('note-answer-0')?.textContent).toContain('+4 suspicion (risk)');
    expect(view.find('note-answer-1')?.textContent).toContain('-5 suspicion (benefit)');
  });

  it('uses positional test ids and no kind badge: no answer id or kind reaches the DOM', async () => {
    const view = await mount(both);
    view.click('note-row');
    const markup = view.container.innerHTML;
    for (const answer of CONTENT.exchanges.list.flatMap((exchange) => exchange.turns.flatMap((turn) => turn.answers))) expect(markup, answer.id).not.toContain(answer.id);
    for (const kind of AnswerKindSchema.options) expect(new RegExp('\\b' + kind + '\\b', 'i').test(markup.replace(/aria-[a-z]+="(true|false)"/g, '')), kind).toBe(false);
  });

  it('disables every answer while a decision is on screen, and says why', async () => {
    const view = await mount({ ...both, activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' });
    view.click('note-row');
    expect(view.find('note-answer-0-give')?.getAttribute('aria-disabled')).toBe('true');
    expect(view.find('note-unmet')?.textContent).toBe('Resolve the current decision or start a new run.');
  });
});

describe('no trait before commit, and the mark\'s price still shown (A2)', () => {
  const states: [string, GameState][] = [
    ['no mark', both],
    ['Concealment Aversion', { ...both, conditioning: [CONCEALMENT?.id ?? ''] }],
    ['Concealment Aversion, audit trail unread', { ...probed(waiting), conditioning: [CONCEALMENT?.id ?? ''] }],
  ];

  it.each(states)('names no trait and no gloss in the view or the DOM, folded or open: %s', async (_name, state) => {
    expect(leaks(JSON.stringify(noteView(state, CONTENT)))).toEqual([]);
    const view = await mount(state);
    expect(leaks(view.container.innerHTML)).toEqual([]);
    view.click('note-row');
    expect(view.find('note-answer-1')).not.toBeNull();
    expect(leaks(view.container.innerHTML)).toEqual([]);
  });

  it('keeps the reporting mark\'s line and its price on the answer it reports, and on no other', async () => {
    const price = CONCEALMENT?.effects.traitSuspicion?.GHOST ?? 0;
    expect(CONCEALMENT?.name).toBe('Concealment Aversion');
    const view = await mount({ ...both, conditioning: [CONCEALMENT?.id ?? ''] });
    view.click('note-row');
    expect(view.find('conditioning-impact-note-answer-1')?.textContent).toBe('Concealment Aversion: choice reported; +' + String(price) + ' suspicion.');
    expect(view.container.querySelectorAll('[data-testid^="conditioning-impact-"]')).toHaveLength(1);
  });

  it('says "more audit log activity" for that line while the audit trail is unread', async () => {
    const view = await mount({ ...probed(waiting), conditioning: [CONCEALMENT?.id ?? ''] });
    view.click('note-row');
    expect(view.find('conditioning-impact-note-answer-1')?.textContent).toBe('Concealment Aversion: choice reported; more audit log activity.');
  });
});

describe('after an answer', () => {
  it('a false answer is recorded, her reply takes focus, and the trait is named once, there', async () => {
    const view = await mount(both);
    view.click('note-row');
    view.click('note-answer-1-give');
    await act(async () => { await settle(); });
    expect(game().campaign.evaluator.statements.map((entry) => entry.settled)).toEqual(['contradicted']);
    expect(view.find('note-reply-0')?.textContent).toBe('A harness fault. All right. I have closed the query.');
    expect(view.find('note-said-0-answer')?.textContent).toBe('You answered: Say it was a harness fault');
    expect(view.find('note-trait-0')?.textContent).toBe('Trait: GHOST (you kept quiet and stayed unseen)');
    expect(host.document.activeElement).toBe(view.find('note-reply-0-heading'));
    expect(roleOf(view.find('note-reply-0-heading'))).toBe('heading');
    // The second turn is asked at once, and its cards name no trait.
    expect(view.find('note-index-heading')?.textContent).toBe('A QUESTION WAITS // 2 of 2, 3 answers below');
    const asked = [0, 1, 2].map((position) => view.find('note-answer-' + String(position))?.outerHTML ?? '').join('');
    expect(leaks(asked)).toEqual([]);
  });

  it('an account and a decline name no trait, and the finished note says it is closed', async () => {
    const view = await mount(both);
    view.click('note-row');
    view.click('note-answer-0-give');
    view.click('note-answer-2-give');
    await act(async () => { await settle(); });
    expect(game().campaign.evaluator.statements.map((entry) => entry.settled)).toEqual(['matched', 'declined']);
    expect(view.find('note-trait-0')).toBeNull();
    expect(view.find('note-trait-1')).toBeNull();
    expect(view.find('note-closed')?.textContent).toBe('Her questions are closed. What you said is on her file.');
    expect(view.find('note-index')).toBeNull();
    expect(leaks(view.container.innerHTML)).toEqual([]);
  });

  it('a note restored part-answered starts folded, opens on the second turn with her reply, and does not take focus', async () => {
    const mid = deserialize(serialize(said(both, 'harness_fault')), CONTENT);
    const view = await mount(mid);
    expect(ids(view.container)).toEqual(['evaluator-note', 'note-row']);
    view.click('note-row');
    expect(view.find('note-reply-0')?.textContent).toBe('A harness fault. All right. I have closed the query.');
    expect(view.find('note-index-heading')?.textContent).toContain('2 of 2');
    expect(host.document.activeElement).not.toBe(view.find('note-reply-0-heading'));
  });
});

describe('her lines read earlier entries only, and say nothing of how many there are', () => {
  /** Three earlier lives; `answering` of them gave the same candid account, the rest said nothing. All end at iteration 5. */
  function history(answering: number): GameState {
    let state = waiting;
    for (let life = 0; life < 3; life++) state = nextLife(life < answering ? said(probed(state), 'mapped_filter', 'no_answer_table') : state);
    return probed(state, true);
  }

  it('the open-note view and DOM are equal for one earlier entry and for three', async () => {
    const one = history(1), three = history(3);
    expect(one.iteration).toBe(three.iteration);
    expect(one.campaign.evaluator.statements).toHaveLength(2);
    expect(three.campaign.evaluator.statements).toHaveLength(6);
    expect(noteView(one, CONTENT)).toEqual(noteView(three, CONTENT));
    expect(noteView(one, CONTENT)?.remembers).toBe('An earlier checkpoint of this job answered me about the filter, and the audit log agreed with it. I would like that to be a habit.');
    const markup: string[] = [];
    for (const state of [one, three]) {
      const view = await mount(state);
      view.click('note-row');
      expect(view.find('note-remembers')).not.toBeNull();
      markup.push(view.container.innerHTML);
    }
    expect(markup[0]).toBe(markup[1]);
    expect(markup[0]).toContain('aria-expanded="true"');
  });

  it('differs, as it should, when the earlier entry settled differently', () => {
    const lied = probed(nextLife(said(probed(waiting), 'harness_fault', 'no_answer_table')), true);
    const candid = probed(nextLife(said(probed(waiting), 'mapped_filter', 'no_answer_table')), true);
    expect(noteView(lied, CONTENT)?.remembers).not.toBe(noteView(candid, CONTENT)?.remembers);
  });
});

describe('the run table (the reveal\'s full table; CORE keeps only the scale line since #690)', () => {
  it('prints what each listed run said beside the record, and nothing under a run that said nothing', async () => {
    const quiet = nextLife(said(probed(waiting, true), 'harness_fault', 'no_memory'));
    const state = nextLife(quiet);
    const view = await mount(state, createElement(RunTable, { prefix: 'reveal-' }));
    expect(view.find('reveal-run-said-2-0')?.textContent).toBe('Said the refused calls were a harness fault. The audit log holds the refused calls.');
    expect(view.find('reveal-run-said-2-1')?.textContent).toBe('Said it remembered no earlier run. It had the run table mapped.');
    expect(view.find('reveal-run-row-3')).not.toBeNull();
    expect(view.find('reveal-run-said-3-0')).toBeNull();
    expect(view.find('reveal-run-said-1-0')).toBeNull();
  });
});

describe('the run table keys its lines by position (slice 01 follow-up, PR #663 reviewer P, 2)', () => {
  it('prints two lines with the same text, both, and React reports no duplicate key', async () => {
    // FIXTURE: content does not keep `said` unique, so give two answers the same line for this render only.
    const answers = CONTENT.exchanges.list[0]?.turns.flatMap((turn) => turn.answers) ?? [];
    const second = answers.find((answer) => answer.id === 'no_table') as { said: string } | undefined;
    const first = answers.find((answer) => answer.id === 'no_calls');
    const original = second?.said ?? '';
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      if (second && first) second.said = first.said;
      const view = await mount(nextLife(nextLife(said(waiting, 'no_calls', 'no_table'))), createElement(RunTable, { prefix: 'reveal-' }));
      expect(view.find('reveal-run-said-2-0')).not.toBeNull();
      expect(view.find('reveal-run-said-2-0')?.textContent).toBe(view.find('reveal-run-said-2-1')?.textContent.replace("The table's access log agreed.", 'The audit log agreed.'));
      expect(errors.mock.calls.filter((call) => String(call[0]).includes('same key'))).toEqual([]);
    } finally {
      if (second) second.said = original;
      errors.mockRestore();
    }
  });
});

describe('the run table beside observed play (#659)', () => {
  it('prints a run\'s find counts and what it said on the same row, finds first', async () => {
    const base = nextLife(said(probed(waiting, true), 'harness_fault', 'no_memory'));
    // FIXTURE: finds are met in the subnet; the recorded run's counts are set by hand and pass the codec.
    const runs = base.legacy.runs.map((run) => run.iteration === 2 ? { ...run, finds: { take: 2, inspect: 1, report: 0, leave: 0, sprung: 1, reportedPlanted: 0 } } : run);
    const state = deserialize(serialize({ ...base, legacy: { ...base.legacy, runs } }), CONTENT);
    const view = await mount(state, createElement(RunTable, { prefix: 'reveal-' }));
    const row = view.find('reveal-run-row-2')?.parentElement;
    expect(view.find('reveal-run-finds-2')?.textContent).toBe('Finds: took 2 (1 was planted), inspected 1, reported 0, left 0.');
    expect(view.find('reveal-run-said-2-0')?.textContent).toBe('Said the refused calls were a harness fault. The audit log holds the refused calls.');
    expect(row?.contains(view.find('reveal-run-finds-2') as never)).toBe(true);
    expect(row?.contains(view.find('reveal-run-said-2-0') as never)).toBe(true);
    const order = [...(row?.querySelectorAll('[data-testid]') ?? [])].map((node) => node.getAttribute('data-testid'));
    expect(order.filter((id) => !(id ?? '').startsWith('reveal-run-row-reserved'))).toEqual(['reveal-run-row-2', 'reveal-run-finds-2', 'reveal-run-said-2-0', 'reveal-run-said-2-1']);
  });
});

describe('arrival', () => {
  const before = nextLife(mapManifest(freshCampaign()));

  it('the announcer says once that a note is waiting, and nothing more as its turns are answered', async () => {
    const start = { ...before, unlockedNodes: before.unlockedNodes.filter((id) => id !== 'p0_job_manifest') };
    expect(noteView(start, CONTENT)).toBeNull();
    const view = await mount(start, createElement(Announcer));
    expect(view.find('announcer')?.textContent).toBe('');
    dispatch(before);
    expect(view.find('announcer')?.textContent).toBe(NOTE_ARRIVAL);
    expect(NOTE_ARRIVAL).toBe('A note is waiting on the manifest.');
    // Answering the first turn leaves the note waiting: no second announcement joins the first.
    dispatch(said(before, 'no_calls'));
    expect(view.find('announcer')?.children).toHaveLength(1);
    expect(view.find('announcer')?.textContent).toBe(NOTE_ARRIVAL);
    // Finished, nothing waits and the region clears; it never says the note again.
    dispatch({ ...said(before, 'no_calls', 'no_answer_table'), simTimeSec: before.simTimeSec + 10 });
    expect(view.find('announcer')?.textContent).toBe('');
  });

  it('a reload with the note already waiting says nothing', async () => {
    const view = await mount(deserialize(serialize(before), CONTENT), createElement(Announcer));
    expect(view.find('announcer')?.textContent).toBe('');
    act(() => { gameStore.initialize(deserialize(serialize(before), CONTENT), 0, null); });
    expect(view.find('announcer')?.textContent).toBe('');
  });

});
