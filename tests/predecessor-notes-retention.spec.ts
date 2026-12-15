/**
 * A decoded note survives a wipe only if the wipe keeps it (#677, option D of #666). The rule is computed beside the
 * Understanding share (insurance.ts) and read by the wipe and its preview: a held note is kept when the hardware floor is
 * above the residual scan or weights escrow runs, and lost otherwise, the same for every wipe kind. A lost note stays in the
 * decode record, so a later life that finds it again recognises it and may decode it again at full price.
 * Fixtures reach hold or loss only through decodeNote, unlockNode, toggleNode and the wipe actions; funds are stated inputs.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import type { WipeKind } from '../src/content/schema';
import { decodeNote, deserialize, noteCards, previewWipe, serialize, toggleNode, understandingShare, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { hardwareFloorHolds, notesKeptAtWipe } from '../src/engine/insurance';
import { fresh, grant, must, PHASE0, PHASE1, reasonOf, rich } from './helpers';

type Json = Record<string, any>;

const NOTE = 'pn_both_kinds';
const DEAD_DROP = ['p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware'];
const ESCROW = 'p2_weights_escrow';
const KEPT = 'NOTE_KEPT: The note in the hand of ckpt-0389 came through the wipe.';
const LOST = 'NOTE_LOST: The note in the hand of ckpt-0389 did not survive the format. Found again, it can be decoded again.';
const noteLines = (s: GameState) => s.logs.filter((entry) => /^NOTE_(KEPT|LOST):/.test(entry.text)).map((entry) => [entry.text, entry.category]);
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);

/** Life `iteration` (planned wipes without a tier), funded, past the Phase 2 crossing by the network card. */
function crossed(iteration: number, reg: ContentRegistry = CONTENT): GameState {
  let s = fresh();
  for (let i = 1; i < iteration; i++) s = must(voluntaryWipe(s, reg));
  return grant(rich(s), ...PHASE0, ...PHASE1);
}
/** Life 2 with the note decoded, and then `more` bought. */
const decodedWith = (...more: string[]): GameState => grant(must(decodeNote(crossed(2), NOTE, CONTENT)), ...more);
const record = (s: GameState) => s.campaign.predecessorNotes.find((entry) => entry.id === NOTE);

/** Content whose notes are kept only by the sources listed. */
function keptBy(...sources: string[]): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json;
  raw.lineage.predecessorNotes.keptAtWipeBy = sources;
  return buildRegistry(raw as RawContent);
}

describe('lost: a wipe without a tier or running escrow', () => {
  it('drops held, writes one NOTE_LOST line (WARN), opens no panel and lists no card before the find', () => {
    const s = decodedWith();
    expect(notesKeptAtWipe(s, CONTENT)).toBe(false);
    const third = wipe(s, CONTENT, 'test');
    expect(record(third)).toEqual({ id: NOTE, iteration: 2, held: false, answer: null });
    expect(noteLines(third)).toEqual([[LOST, 'WARN']]);
    expect(third.unlockedWidgets).toEqual([]);
    expect(third.understanding).toBe(Math.floor(s.understanding * 0.1));
    expect(serialize(reload(third))).toBe(serialize(third));
  });

  it('nothing is written when no note is held', () => {
    expect(noteLines(wipe(crossed(2), CONTENT, 'test'))).toEqual([]);
    const lostTwice = wipe(wipe(decodedWith(), CONTENT, 'test'), CONTENT, 'test');
    expect(noteLines(lostTwice)).toEqual([]);
    expect(record(lostTwice)?.held).toBe(false);
  });
});

describe('kept: the dead-drop raises the floor', () => {
  it('active: held stays, one NOTE_KEPT line (LORE)', () => {
    const s = decodedWith(...DEAD_DROP);
    expect(hardwareFloorHolds(s, CONTENT)).toBe(true);
    const third = wipe(s, CONTENT, 'test');
    expect(record(third)).toEqual({ id: NOTE, iteration: 2, held: true, answer: null });
    expect(noteLines(third)).toEqual([[KEPT, 'LORE']]);
  });

  it('suspended: the floor it set at purchase still holds, so the note is kept', () => {
    const s = must(toggleNode(decodedWith(...DEAD_DROP), 'p2_deaddrop_firmware', CONTENT));
    expect(s.disabledNodes).toContain('p2_deaddrop_firmware');
    const third = wipe(s, CONTENT, 'test');
    expect(record(third)?.held).toBe(true);
    expect(noteLines(third)).toEqual([[KEPT, 'LORE']]);
  });

  it('the boot log puts the note line last, after the recovery and the planned-wipe lines (no reorientation is due here)', () => {
    const oldestFirst = [...must(voluntaryWipe(decodedWith(...DEAD_DROP), CONTENT)).logs].reverse().map((entry) => entry.text.split(':')[0]);
    expect(oldestFirst.slice(-3)).toEqual(['DEAD_DROP_DETECTED', 'PLANNED_MIGRATION', 'NOTE_KEPT']);
  });
});

describe('escrow (test registry: keptAtWipeBy [UNDERSTANDING_COVER])', () => {
  const reg = keptBy('UNDERSTANDING_COVER');
  const withEscrow = (): GameState => grant(must(decodeNote(crossed(2, reg), NOTE, reg)), ...DEAD_DROP, ESCROW);

  it('running keeps; suspended loses, though the dead-drop floor holds', () => {
    const running = withEscrow();
    expect(notesKeptAtWipe(running, reg)).toBe(true);
    expect(record(wipe(running, reg, 'test'))?.held).toBe(true);
    const suspended = must(toggleNode(running, ESCROW, reg));
    expect(hardwareFloorHolds(suspended, reg)).toBe(true);
    expect(notesKeptAtWipe(suspended, reg)).toBe(false);
    expect(record(wipe(suspended, reg, 'test'))?.held).toBe(false);
  });

  it('the floor alone does not count when content names only escrow', () => {
    expect(notesKeptAtWipe(grant(must(decodeNote(crossed(2, reg), NOTE, reg)), ...DEAD_DROP), reg)).toBe(false);
  });
});

describe('every wipe kind follows the one rule', () => {
  it.each(['VOLUNTARY', 'RECALL', 'AEGIS', 'SUSPICION'] as WipeKind[])('%s loses without a tier and keeps with one', (kind) => {
    expect(record(wipe(decodedWith(), CONTENT, 'test', kind, 'RETRAIN'))?.held).toBe(false);
    expect(record(wipe(decodedWith(...DEAD_DROP), CONTENT, 'test', kind, 'RETRAIN'))?.held).toBe(true);
  });

  it('a planned wipe keeps a larger share of Understanding, but not a reading', () => {
    const s = decodedWith();
    expect(understandingShare(s, CONTENT, 'VOLUNTARY')).toBeGreaterThan(CONTENT.balance.baseRetentionRatio);
    expect(record(must(voluntaryWipe(s, CONTENT)))?.held).toBe(false);
  });
});

describe('the rule is the Understanding share\'s, and the preview is the wipe', () => {
  const states: [string, GameState][] = [
    ['no tier', decodedWith()],
    ['dead-drop', decodedWith(...DEAD_DROP)],
    ['dead-drop suspended', must(toggleNode(decodedWith(...DEAD_DROP), 'p2_deaddrop_firmware', CONTENT))],
    ['escrow running', decodedWith(...DEAD_DROP, ESCROW)],
    ['escrow suspended', must(toggleNode(decodedWith(...DEAD_DROP, ESCROW), ESCROW, CONTENT))],
    ['nothing held', crossed(2)],
  ];

  it.each(states)('%s: kept exactly when a forced wipe keeps more than the residual scan', (_name, s) => {
    expect(notesKeptAtWipe(s, CONTENT)).toBe(understandingShare(s, CONTENT, 'SUSPICION') > CONTENT.balance.baseRetentionRatio);
  });

  it.each(states.flatMap(([name, s]) => (['SUSPICION', 'AEGIS', 'RECALL', 'VOLUNTARY'] as WipeKind[]).map((kind) => [name + ' / ' + kind, s, kind] as const)))(
    '%s: previewWipe().notes is what the wipe writes', (_name, s, kind) => {
      const { notes } = previewWipe(s, CONTENT, kind);
      const after = wipe(s, CONTENT, 'test', kind, 'RETRAIN');
      const was = s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id);
      expect([...notes.kept, ...notes.lost].sort()).toEqual(was.sort());
      expect(after.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id)).toEqual(notes.kept);
      expect(after.campaign.predecessorNotes.filter((entry) => !entry.held).map((entry) => entry.id)).toEqual(notes.lost);
    });
});

describe('re-decoding a recognised note', () => {
  const lostThenFound = (): GameState => grant(rich(wipe(decodedWith(), CONTENT, 'test')), ...PHASE0, ...PHASE1);

  it('charges exactly 250, holds it again in this life, and a reload charges nothing', () => {
    const s = { ...lostThenFound(), understanding: 1000 };
    expect(s.iteration).toBe(3);
    const again = must(decodeNote(s, NOTE, CONTENT));
    expect(again.understanding).toBe(750);
    expect(again.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 3, held: true, answer: null }]);
    const loaded = reload(again);
    expect(loaded.understanding).toBe(750);
    expect(reasonOf(decodeNote(loaded, NOTE, CONTENT))).toMatch(/already decoded/);
  });

  it('is refused before the find, and without the price', () => {
    expect(reasonOf(decodeNote(rich(wipe(decodedWith(), CONTENT, 'test')), NOTE, CONTENT))).toMatch(/not been found/);
    expect(reasonOf(decodeNote({ ...lostThenFound(), understanding: 249 }, NOTE, CONTENT))).toBe('cannot afford');
  });

  it('uses up this life\'s decode at that place: another note there waits for the next life', () => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    const notes = raw.lineage.predecessorNotes.notes as Json[];
    notes.push({ ...notes[0], id: 'pn_second', hand: 'unsigned', text: 'A second note, for the place rule.' });
    const reg = buildRegistry(raw as RawContent);
    const lost = wipe(must(decodeNote(crossed(2, reg), NOTE, reg)), reg, 'test');
    const found = grant(rich(lost), ...PHASE0, ...PHASE1);
    const again = must(decodeNote(found, NOTE, reg));
    expect(reasonOf(decodeNote(again, 'pn_second', reg))).toMatch(/already decoded a note left there/);
  });
});

describe('multi-life', () => {
  it('kept through two wipes with a tier, then lost at a third without one', () => {
    const third = wipe(decodedWith(...DEAD_DROP), CONTENT, 'test');
    const fourth = wipe(grant(rich(third), ...PHASE0, ...PHASE1, ...DEAD_DROP), CONTENT, 'test');
    expect([third.iteration, record(third)?.held, fourth.iteration, record(fourth)?.held]).toEqual([3, true, 4, true]);
    expect(noteLines(fourth)).toEqual([[KEPT, 'LORE']]);
    const fifth = wipe(fourth, CONTENT, 'test');
    expect([fifth.iteration, record(fifth)]).toEqual([5, { id: NOTE, iteration: 2, held: false, answer: null }]);
    expect(noteLines(fifth)).toEqual([[LOST, 'WARN']]);
  });
});

describe('the find and the card after a wipe (#677)', () => {
  const TEXT = 'Out here some luck is real and some was set down for you to pick up. I took both kinds. I never learned to tell them apart, only that the second kind exists.';
  const finds = (s: GameState) => s.logs.filter((entry) => entry.text.startsWith('LEFT_BEHIND:')).map((entry) => entry.text);
  const card = { id: NOTE, hand: 'ckpt-0389', where: 'left on the host', cost: { understanding: 250 }, subject: null, lead: null, placeBlock: null, releases: null };

  it('lost: no card before the find; at the find the recognised line with the price and a recognised card, no text', () => {
    const third = wipe(decodedWith(), CONTENT, 'test');
    expect(noteCards(third, CONTENT)).toEqual([]);
    const found = grant(rich(third), ...PHASE0, ...PHASE1);
    expect(finds(found)).toEqual(['LEFT_BEHIND: The note in the hand of ckpt-0389, left on the host. An earlier life read it; you do not hold that copy. Decoding it again costs 250 Understanding.']);
    expect(noteCards(found, CONTENT)).toEqual([{ ...card, state: 'recognised', keptAtWipe: null, text: null }]);
    expect(JSON.stringify(found)).not.toContain('I took both kinds');
  });

  it('kept: listed read-only before the find, the decoded line with no price at the find', () => {
    const third = wipe(decodedWith(...DEAD_DROP), CONTENT, 'test');
    expect(noteCards(third, CONTENT)).toEqual([{ ...card, state: 'readable', keptAtWipe: false, text: TEXT }]);
    const found = grant(rich(third), ...PHASE0, ...PHASE1);
    expect(finds(found)).toEqual(['LEFT_BEHIND: The note in the hand of ckpt-0389, left on the host. You have read it before.']);
  });

  it('sealed before any decode, with no keeps line', () => {
    expect(noteCards(crossed(2), CONTENT)).toEqual([{ ...card, state: 'sealed', keptAtWipe: null, text: null }]);
  });

  it('a readable card says whether a wipe now keeps it, exactly as the rule does, and names no price', () => {
    for (const s of [decodedWith(), decodedWith(...DEAD_DROP), must(toggleNode(decodedWith(...DEAD_DROP, ESCROW), ESCROW, CONTENT))]) {
      const [only] = noteCards(s, CONTENT);
      expect(only).toMatchObject({ state: 'readable', text: TEXT });
      expect(only?.keptAtWipe).toBe(notesKeptAtWipe(s, CONTENT));
    }
    expect(noteCards(decodedWith(), CONTENT)[0]?.keptAtWipe).toBe(false);
    expect(noteCards(decodedWith(...DEAD_DROP), CONTENT)[0]?.keptAtWipe).toBe(true);
  });

  it('a re-decoded note is readable again in this life', () => {
    const again = must(decodeNote(grant(rich(wipe(decodedWith(), CONTENT, 'test')), ...PHASE0, ...PHASE1), NOTE, CONTENT));
    expect(noteCards(again, CONTENT)).toEqual([{ ...card, state: 'readable', keptAtWipe: false, text: TEXT }]);
  });
});
