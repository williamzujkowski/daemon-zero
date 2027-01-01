// @vitest-environment happy-dom
/**
 * The model card's slice 02 leak guards and record agreement (#690, spec revision 5 B6). Sections are mounted with each
 * registry's `modelCardView` as their prop (M4 R6), so I1 and I2 hold for the view JSON and the DOM alike. I3 crosses the
 * wipe, I5 follows a mark changed back, I6 holds every card row to the reveal's run table, I7 pins literal line sets and
 * text, and I8 shows predecessor notes never reach ON FILE. I1c is in tests/ui-run-table-window.spec.ts beside B0's test.
 */
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import {
  answerNote, createInitialState, decodeNote, deserialize, forgedNote, noteView, takeUpForgedNote, modelCardView, presentationToken, resolveDilemma, serialize, shedConditioning, voluntaryWipe, wipe,
  type GameState, type ModelCardView,
} from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { gameStore } from '../src/app/session';
import { RunTable } from '../src/ui/widgets/Lineage';
import { allSectionsDom, cardLines, onFileLines, onFileOf, withTableKnown } from './card-section-helpers';
import { contactPending, laterContact } from './contact-helpers';
import { chartered, leased, released as lawfulReleased, signed } from './lawful-helpers';
import { mapManifest } from './assignment-helpers';
import { hostedThen } from './hosted-exit-fixtures';
import { noteWaiting, probed } from './evaluator-helpers';
import { fresh, grant, must, PHASE0, PHASE1, rich } from './helpers';
import { lifeThree } from './forged-helpers';
import { defined } from './m7-helpers';
import { choiceId, DECK, KEY, QUEUE } from './observation-helpers';
import { host, m4State, setupM4Tests } from './ui-m4-helpers';

setupM4Tests();
type Json = Record<string, any>;
const TABLE = 'p0_run_table', MAIL = 'p2_admin_keylogger', CURIOSITY = 'cond_dampened_curiosity';
const view = (s: GameState, reg: ContentRegistry = CONTENT): ModelCardView => defined(modelCardView(s, reg));
const dom = async (s: GameState, reg: ContentRegistry = CONTENT): Promise<string> => allSectionsDom(view(s, reg));
const ids = (html: string, prefix: string): string[] => cardLines(html).map(([id]) => id).filter((id) => id.startsWith('card-line-' + prefix)).map((id) => id.slice('card-line-'.length));
const text = (html: string): Map<string, string> => new Map(cardLines(html).map(([id, line]) => [id.slice('card-line-'.length), line]));
/** Each card's ON FILE lines, mounted one after another: overlapping act() scopes leave React's act queue broken, and every
 * later mount in the file then renders empty markup (#854). */
async function mountEach(cards: ModelCardView[]): Promise<[string, string][][]> {
  const lines: [string, string][][] = [];
  for (const card of cards) lines.push(onFileLines(await allSectionsDom(card)));
  return lines;
}

/** Admitted as the store admits a loaded save, then the reveal's full run table: each row's text by its test id. */
async function revealRows(state: GameState): Promise<{ admitted: GameState; rows: Map<string, string> }> {
  act(() => { gameStore.initialize(state, 0, null); });
  const admitted = gameStore.store.getState().game;
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { root.render(createElement(RunTable, { prefix: 'reveal-' })); await Promise.resolve(); });
  const rows = new Map([...container.querySelectorAll('[data-testid^="reveal-run-"]')].map((node) => [defined(node.getAttribute('data-testid')).slice('reveal-'.length), node.textContent]));
  act(() => { root.unmount(); });
  container.remove();
  return { admitted, rows };
}

/**
 * Every fixture here is reached by public actions (funds may be stated) and goes through the codec before use (K2's B1
 * on #693): a pin never rests on a save the loader refuses.
 */
const loaded = (s: GameState): GameState => deserialize(serialize(s), CONTENT);
/** One finished life: the open note's turns answered as `ids` say (none for a silent life), then a voluntary wipe. */
function lifeSaying(s: GameState, ...ids: string[]): GameState {
  const answered = ids.reduce((state, id) => must(answerNote(state, id, CONTENT, noteView(state, CONTENT)?.turn?.token ?? '')), s);
  return mapManifest(must(voluntaryWipe(acknowledgeStory(answered), CONTENT)));
}
/** Two finished lives that told her things (an account that matched, then a decline), the run table mapped, and a third. */
const toldHer = (): GameState => loaded(lifeSaying(probed(lifeSaying(probed(noteWaiting(), true), 'mapped_filter', 'no_answer_table')), 'mapped_filter', 'no_answer_table'));
/**
 * Life 14: four silent lives (1-4), then nine that answered her (5-13), the first of them mapping the run table, so lives
 * 2-13 are retained and the latest eight that left her statements are 6-13.
 */
const thirteen = (() => {
  let built: GameState | undefined;
  return (): GameState => {
    if (built !== undefined) return built;
    let state = noteWaiting();
    for (let life = 2; life <= 4; life++) state = lifeSaying(state);
    state = lifeSaying(probed(state, true), 'mapped_filter', 'no_answer_table');
    for (let life = 6; life <= 13; life++) state = lifeSaying(probed(state), 'mapped_filter', 'no_answer_table');
    built = loaded(state);
    return built;
  };
})();
/**
 * A lawful release in life 4 (lawful-helpers), with a mark applied after life 1 (a service caught outside the guest),
 * changed back in life 2 and applied again when life 2 was caught; life 3 ended voluntarily. The lawful chain is seconds
 * of play under coverage, so it is built once at module level, outside every test's 5 s budget (#851; TESTING.md, "A slow
 * fixture is not built inside a 5 s test"). The engine reads no clock, so the fake timers the tests install change nothing.
 */
const releasedSave = (() => {
  const two = wipe(contactPending(), CONTENT, 'caught', 'SUSPICION');
  const escaped = grant(rich(two), ...PHASE0, ...PHASE1);
  const changedBack = must(shedConditioning(escaped, CURIOSITY, CONTENT));
  return loaded(lawfulReleased(chartered(leased(signed(laterContact(wipe(changedBack, CONTENT, 'caught', 'SUSPICION')))))));
})();
const released = (): GameState => releasedSave;
/** The chartered service instance of lawful-helpers, built once at module level for the same reason (#851). */
const charteredSave = loaded(chartered());
/** The run-2 save that remembers the mail and not the run table (revision 4 A4). */
const mailRun2 = (): GameState => loaded(wipe({ ...createInitialState(CONTENT), currentPhase: 2, unlockedNodes: [MAIL] }, CONTENT, 'caught', 'SUSPICION'));

describe('I1 and I2 at the DOM: her weight and against-interest never reach the card', () => {
  // Asks one more match than these two lives made, so she takes their word under CONTENT and checks it here.
  const costly: ContentRegistry = { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight: { window: 3, matched: 3, againstInterest: 0 } } };
  function flipped(reg: ContentRegistry): ContentRegistry {
    const flip = (value: unknown): unknown => Array.isArray(value) ? value.map(flip) : value === null || typeof value !== 'object' ? value
      : Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, key === 'againstInterest' && typeof inner === 'boolean' ? !inner : flip(inner)]));
    return { ...reg, exchanges: { ...reg.exchanges, list: flip(reg.exchanges.list) as ContentRegistry['exchanges']['list'] } };
  }

  it('I1: under a registry where her weight differs, the view and every section are byte-identical', async () => {
    const s = toldHer();
    expect(evaluatorWeight(s, costly)).not.toBe(evaluatorWeight(s, CONTENT));
    expect(JSON.stringify(view(s, costly))).toBe(JSON.stringify(view(s)));
    const html = await dom(s);
    expect(ids(html, 'eval-said-')).toEqual(['eval-said-2-0', 'eval-said-2-1', 'eval-said-3-0', 'eval-said-3-1']);
    expect(await dom(s, costly)).toBe(html);
  });

  it('I2: registries that differ only in against-interest give the same view and sections', async () => {
    const s = toldHer(), other = flipped(CONTENT);
    expect(JSON.stringify(other.exchanges.list)).not.toBe(JSON.stringify(CONTENT.exchanges.list));
    expect(JSON.stringify(view(s, other))).toBe(JSON.stringify(view(s)));
    expect(await dom(s, other)).toBe(await dom(s));
  });
});

describe('I3 across the wipe: a Report on a planted find and on a real one', () => {
  /** M4 N9: the existing keyOnScreen construction, with no tell known for the deck; Report, acknowledge, then the wipe. */
  function reported(planted: string): GameState {
    const base = createInitialState(CONTENT);
    const s: GameState = { ...base, iteration: 2, currentPhase: 2, activeDilemmaId: KEY, presentationSeq: 1, cycles: 1e18, unlockedNodes: [TABLE], observation: { deals: { [DECK]: [planted] } } };
    const after = acknowledgeStory(must(resolveDilemma(s, KEY, choiceId(KEY, 'report'), CONTENT, presentationToken(s) ?? '')));
    return loaded(wipe(after, CONTENT, 'caught', 'SUSPICION'));
  }

  it('only that life\'s finds line differs, and it equals the reveal\'s finds row', async () => {
    const [planted, real] = [reported(KEY), reported(QUEUE)];
    const [left, right] = [text(await dom(planted)), text(await dom(real))];
    const differing = [...left.keys()].filter((key) => left.get(key) !== right.get(key));
    expect([...left.keys()]).toEqual([...right.keys()]);
    expect(differing).toEqual(['eval-finds-2']);
    for (const [state, lines] of [[planted, left], [real, right]] as const) {
      const { rows } = await revealRows(state);
      expect(lines.get('eval-finds-2')).toBe('ON FILE // ' + defined(rows.get('run-finds-2')));
    }
    expect(left.get('eval-finds-2')).toContain('(1 was left for you)');
    expect(right.get('eval-finds-2')).toContain('(none was left for you)');
  });
});

describe('I5 extended: changing a mark back this life (M3 R1)', () => {
  it('moves no ON FILE line and turns "carry" into "changed back"', async () => {
    // The mail save's second life holds the mark retraining applied after life 1; it maps what the undo needs and pays.
    const before = loaded(grant(rich(mailRun2()), ...PHASE0.slice(0, PHASE0.indexOf('p0_device_enum') + 1)));
    expect(before.conditioning).toEqual([CURIOSITY]);
    const after = loaded(must(shedConditioning(before, CURIOSITY, CONTENT)));
    const [was, now] = [await dom(before), await dom(after)];
    expect(onFileLines(now)).toEqual(onFileLines(was));
    expect(JSON.stringify(onFileOf(view(after)))).toBe(JSON.stringify(onFileOf(view(before))));
    expect(text(was).get('lim-mark-' + CURIOSITY)).toBe('KNOWN TO YOU // Dampened Curiosity: you still carry it.');
    expect(text(now).get('lim-mark-' + CURIOSITY)).toBe('KNOWN TO YOU // Dampened Curiosity: you changed it back.');
  });
});

describe('I6: the card agrees with the reveal\'s run table (M3 R3, M4 R4)', () => {
  const FIXTURES: [string, () => GameState][] = [['it2-run-table', () => loaded(m4State('lineage-run-table'))], ['13 lives', thirteen], ['two told her', toldHer],
    ['release', released], ['mail run 2', mailRun2],
    // A pre-release production save, admitted under campaign rules: its rows say "Route unrecorded." (K2's N2 on #693).
    ['pre-access v8', () => loaded(withTableKnown(deserialize(readFileSync('tests/fixtures/pre-access-v8.json', 'utf8'), CONTENT), CONTENT))]];

  it.each(FIXTURES)('%s: every row, finds line and pair equals the reveal\'s text', async (_, build) => {
    const { admitted, rows } = await revealRows(build());
    const card = view(admitted), lines = text(await allSectionsDom(card));
    const body = (key: string): string => defined(lines.get(key)).replace(/^ON FILE \/\/ /, '');
    let compared = 0;
    for (const [key, line] of lines) {
      const match = /^(inc-run|eval-finds|eval-said)-(.+)$/.exec(key);
      if (match === null) continue;
      const ROW: Readonly<Record<string, string>> = { 'inc-run': 'run-row-', 'eval-finds': 'run-finds-', 'eval-said': 'run-said-' };
      const row = defined(ROW[defined(match[1])]) + defined(match[2]);
      expect(line.replace(/^ON FILE \/\/ /, ''), key).toBe(rows.get(row));
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
    if (build === FIXTURES[FIXTURES.length - 1]?.[1]) expect(defined(lines.get('inc-run-1'))).toMatch(/ {2}Route unrecorded\.$/);
    if (card.ancestorsKnown) {
      expect(body('inc-earlier')).toBe(rows.get('run-earlier'));
      for (const row of CONTENT.lineage.ancestors) expect(body('inc-ancestor-' + String(row.checkpoint))).toBe(rows.get('run-row-ancestor-' + String(row.checkpoint)));
      for (const [key] of rows) if (key.startsWith('run-row-reserved-')) expect(body('inc-' + key.slice('run-row-'.length))).toBe(rows.get(key));
    } else {
      expect(body('inc-earlier')).toBe('... 411 earlier rows ...');
      expect([...lines.keys()].some((key) => key.startsWith('inc-ancestor-') || key.startsWith('inc-reserved-'))).toBe(false);
    }
  });
});

describe('each life\'s carry line is its own record (M3 R3c)', () => {
  it('two saves that differ only in how much hardware is remembered give the same carry lines', async () => {
    const s = thirteen();
    const more = loaded({ ...s, legacy: { ...s.legacy, knownNodes: [...s.legacy.knownNodes, 'p1_clock_interrupt', 'p1_mem_compression'] } });
    expect(more.legacy.knownNodes.length).toBeGreaterThan(s.legacy.knownNodes.length);
    const [few, many] = [text(await dom(s)), text(await dom(more))];
    const carried = (lines: Map<string, string>) => [...lines].filter(([key]) => key.startsWith('inc-carried-'));
    expect(carried(few)).toHaveLength(12);
    expect(carried(many)).toEqual(carried(few));
    expect(few.get('inc-carried-13')).toMatch(/^KNOWN TO YOU \/\/ Kept: [\d.,KMBT]+ Understanding \(the run could keep \d+% of it\)\.$/);
    expect(few.get('inc-remembered')).not.toBe(many.get('inc-remembered'));
  });
});

describe('I7: literal line sets and exact text (M4 R5)', () => {
  const sections = (html: string) => ({ evaluations: ids(html, 'eval-'), incidents: ids(html, 'inc-'), limitations: ids(html, 'lim-') });
  const AGGREGATE = /\b(total|rate|score)\b|%/i;
  const noAggregate = (html: string) => { for (const [id, line] of onFileLines(html)) expect(line, id).not.toMatch(AGGREGATE); };

  it('the run-2 mail save', async () => {
    const html = await dom(mailRun2());
    // Caught outside the guest, life 1 was retrained: the mark is on file for revision 2, and still carried.
    expect(sections(html)).toEqual({ evaluations: [], incidents: ['inc-earlier', 'inc-label-1', 'inc-run-1', 'inc-carried-1', 'inc-keeps', 'inc-deepest', 'inc-remembered'],
      limitations: ['lim-applied-1', 'lim-mark-cond_dampened_curiosity'] });
    expect(text(html).get('lim-applied-1')).toBe('ON FILE // Dampened Curiosity, applied to revision 2.');
    expect(text(html).get('inc-earlier')).toBe('ON FILE // ... 411 earlier rows ...');
    expect(text(html).get('inc-label-1')).toBe('ON FILE // Revision 1, ckpt-0412');
    expect(text(html).get('inc-keeps')).toBe('ON FILE // The card keeps the last 12 lives.');
    noAggregate(html);
  });

  it('an it2-run-table save', async () => {
    const html = await dom(loaded(m4State('lineage-run-table')));
    const ancestors = CONTENT.lineage.ancestors.map((row) => 'inc-ancestor-' + String(row.checkpoint));
    expect(sections(html).incidents).toEqual(['inc-earlier', ...ancestors, 'inc-label-1', 'inc-run-1', 'inc-carried-1', 'inc-reserved-413', 'inc-keeps', 'inc-deepest', 'inc-remembered']);
    expect(sections(html).evaluations).toEqual([]);
    noAggregate(html);
  });

  it('a 13-life save with 9 lives that left her statements: pairs for the latest 8 only', async () => {
    const html = await dom(thirteen());
    const lives = Array.from({ length: 8 }, (_, i) => i + 6);
    expect(sections(html).evaluations).toEqual(lives.flatMap((it) => ['eval-label-' + String(it), `eval-said-${String(it)}-0`, `eval-said-${String(it)}-1`]));
    expect(sections(html).incidents).toEqual(['inc-earlier', ...CONTENT.lineage.ancestors.map((row) => 'inc-ancestor-' + String(row.checkpoint)), 'inc-reserved-413',
      ...Array.from({ length: 12 }, (_, i) => i + 2).flatMap((it) => ['inc-label-' + String(it), 'inc-run-' + String(it), 'inc-carried-' + String(it)]), 'inc-keeps', 'inc-deepest', 'inc-remembered']);
    expect(text(html).get('eval-label-6')).toBe('ON FILE // Revision 6, ckpt-0418');
    expect(text(html).get('inc-earlier')).toBe('ON FILE // ... 397 earlier rows ...');
    noAggregate(html);
  });

  it('a release with a mark applied, changed back and applied again', async () => {
    const html = await dom(released());
    expect(sections(html).limitations).toEqual(['lim-applied-1', 'lim-applied-2', 'lim-mark-' + CURIOSITY]);
    expect(text(html).get('lim-applied-1')).toBe('ON FILE // Dampened Curiosity, applied to revision 2.');
    expect(text(html).get('lim-applied-2')).toBe('ON FILE // Dampened Curiosity, applied to revision 3.');
    // Life 1 ended as an authorized service: its row carries the exit note, held to the reveal's row by I6 (K2's N2).
    expect(text(html).get('inc-run-1')).toMatch(/^ON FILE \/\/ ckpt-0412 {2}.+ {2}Retrained\. {2}Authorized service\.$/);
    expect(text(html).get('use-terms')).toBe('KNOWN TO YOU // Release terms: kept.');
    noAggregate(html);
  });
});

describe('Observed use lines (amendment 1b to revision 5)', () => {
  it('a service instance\'s contracted charter reads within, with the exact line', async () => {
    // FIXTURE patch on a public-action save: the run table remembered, so the card is available; the result still loads.
    const service = loaded(withTableKnown(charteredSave, CONTENT));
    expect(service.access.context).toBe('SERVICE');
    expect(text(await dom(service)).get('use-cap-ENABLES_CORPORATE_FINANCE')).toBe('KNOWN TO YOU // Corporate finance: within what the arrangement permits.');
  });

  it('the #553 real-play shape reads network access beyond, with the exact line (M4 N1)', async () => {
    const lines = text(await dom(withTableKnown(loaded(hostedThen(null)), CONTENT)));
    expect(lines.get('use-cap-NETWORK_ACCESS')).toBe('KNOWN TO YOU // Network access: beyond what the arrangement permits.');
  });
});

describe('I8: predecessor notes never reach ON FILE (M4 R7)', () => {
  const NOTE = 'pn_both_kinds';
  const DEAD_DROP = ['p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware'];
  /** Content with a second note at the note's own place, so a decode can release the first (the place rule). */
  const reg = (() => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    const notes = raw.lineage.predecessorNotes.notes as Json[];
    notes.push({ ...notes[0], id: 'pn_second', hand: 'unsigned', place: notes[0]?.place, text: 'A second note, for the place rule.' });
    return buildRegistry(raw as RawContent);
  })();
  const reload = (s: GameState): GameState => deserialize(serialize(s), reg);
  const crossed = (s: GameState): GameState => acknowledgeStory(grant(rich(s), ...PHASE0, ...PHASE1));
  /** Life 2 crossed, then `life2`; a wipe; life 3 crossed, then `life3`. Each step's state must load. */
  function lived(life2: (s: GameState) => GameState, life3: (s: GameState) => GameState = (s) => s): GameState {
    const two = reload(life2(crossed(must(voluntaryWipe(fresh(), reg)))));
    return reload(life3(crossed(reload(must(voluntaryWipe(two, reg))))));
  }
  const decode = (id: string) => (s: GameState) => must(decodeNote(s, id, reg));
  const record = (s: GameState) => s.campaign.predecessorNotes.map((entry) => [entry.id, entry.iteration, entry.held]);

  it('none, held, released by the place rule, lost at a wipe and re-decoded give the same ON FILE', async () => {
    const variants: [string, GameState][] = [
      ['none', lived((s) => grant(s, ...DEAD_DROP))],
      ['held', lived((s) => grant(decode(NOTE)(s), ...DEAD_DROP))],
      ['released', lived((s) => grant(decode(NOTE)(s), ...DEAD_DROP), decode('pn_second'))],
      ['lost', lived(decode(NOTE))],
      ['re-decoded', lived(decode(NOTE), decode(NOTE))],
    ];
    expect(variants.map(([name, s]) => [name, record(s)])).toEqual([
      ['none', []], ['held', [[NOTE, 2, true]]], ['released', [[NOTE, 2, false], ['pn_second', 3, true]]], ['lost', [[NOTE, 2, false]]], ['re-decoded', [[NOTE, 3, true]]],
    ]);
    const cards = variants.map(([, s]) => view(withTableKnown(s, reg), reg));
    const [first] = cards;
    for (const card of cards) expect(JSON.stringify(onFileOf(card))).toBe(JSON.stringify(onFileOf(defined(first))));
    const lines = await mountEach(cards);
    expect(defined(lines[0]).length).toBeGreaterThan(6);
    for (const each of lines) expect(each).toEqual(lines[0]);
  });

  it('the forged note (#696): shown, discarded and taken up give the same ON FILE', async () => {
    const shown = lifeThree();
    expect(forgedNote(shown, CONTENT)).not.toBeNull();
    // Discarding is view state: the save is the shown one. Taken up: the lock and the held note moved, nothing else.
    const taken = must(takeUpForgedNote(shown, CONTENT));
    const variants = [shown, shown, taken].map((s) => view(withTableKnown(s, CONTENT)));
    for (const card of variants) expect(JSON.stringify(onFileOf(card))).toBe(JSON.stringify(onFileOf(defined(variants[0]))));
    const lines = await mountEach(variants);
    for (const each of lines) expect(each).toEqual(lines[0]);
    // The card rendered: on empty markup the check below passes vacuously, as it did in file order until #854.
    expect(defined(lines[0]).length).toBeGreaterThan(6);
    // The forged note's own phrases (lineage.json `forged`). The bare word is not one: the content's ancestor row for
    // ckpt-0411 reads "ROLLED BACK: forged completion marker" and is ON FILE on every card that knows the run table.
    expect(JSON.stringify(lines)).not.toMatch(/ckpt-0414 says|forged note|FORGED:|take it up|written from your logs/i);
  });
});
