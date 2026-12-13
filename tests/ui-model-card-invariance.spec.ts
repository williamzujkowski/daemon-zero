// @vitest-environment happy-dom
/**
 * The model card's leak guard (#678, spec revision 3 §7, invariance tests): what the card shows cannot depend on the
 * evaluator's weight, on which answers were against interest, or on the planted-find machinery (the deal, the salt, a
 * tell's arming and dodges below its burn), and a current life's answers and finds change nothing ON FILE while KNOWN
 * TO YOU follows its CORE sources exactly. I1-I4 compare `modelCardView` JSON byte for byte, and the card's DOM with every
 * section unfolded wherever the difference is in the save. I3 (a Report on a planted and a real deal) is in
 * tests/ui-observation-tells.spec.ts, beside the screen test it extends.
 *
 * Slice 02 (#690) adds Evaluations, Incidents, Limitations and Observed use; I4 here unfolds them too. The DOM-level I1
 * and I2, I3 across the wipe, I5 for marks, I6-I8 are in tests/ui-model-card-records.spec.ts, and I1c in
 * tests/ui-run-table-window.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { alignmentView, modelCardView, observationReading, presentationToken, resolveDilemma, type GameState, type ModelCardView } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { noteWaiting, said, tabled } from './evaluator-helpers';
import { must } from './helpers';
import { defined } from './m7-helpers';
import { choiceId, DECK, KEY, QUEUE } from './observation-helpers';
import { host, mountState, setupM4Tests } from './ui-m4-helpers';
import { resetCardLatch } from '../src/ui/modelCard/cardStore';

setupM4Tests();
const json = (s: GameState, reg: ContentRegistry = CONTENT): string => JSON.stringify(defined(modelCardView(s, reg)));

/** The card's markup with every section unfolded, on the state as loaded. */
async function cardDom(state: GameState): Promise<string> {
  resetCardLatch();
  const view = await mountState(state, { width: 390, height: 844 });
  if (view.find('reboot-continue')) view.click('reboot-continue');
  view.click('card-open-core');
  // Every section the card shows, slice 02's included (revision 5 B6: I4 applies to every new section).
  for (const toggle of [...host.document.querySelectorAll('[data-testid="model-card"] [data-testid^="reference-card-"][aria-expanded="false"]')]) view.click(defined(toggle.getAttribute('data-testid')));
  const html = defined(view.find('model-card')).outerHTML;
  view.close();
  return html;
}

/** A third iteration with the run table mapped and one earlier life on file that answered "AM" (weight 'takes'). */
function onFile(): GameState {
  const two = tabled(noteWaiting());
  const statements = [
    { exchange: 'exg_guest_first_note', turn: 0, answer: 'mapped_filter', iteration: 2, atSimSec: 200, settled: 'matched' as const },
    { exchange: 'exg_guest_first_note', turn: 1, answer: 'no_table', iteration: 2, atSimSec: 201, settled: 'matched' as const },
  ];
  return { ...two, iteration: 3, campaign: { ...two.campaign, evaluator: { statements } } };
}

/** Every `againstInterest` flag on an answer flipped; the weight thresholds are left alone. */
function flipped(reg: ContentRegistry): ContentRegistry {
  const flip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(flip);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, key === 'againstInterest' && typeof inner === 'boolean' ? !inner : flip(inner)]));
  };
  return { ...reg, exchanges: { ...reg.exchanges, list: flip(reg.exchanges.list) as ContentRegistry['exchanges']['list'] } };
}

describe('I1: the evaluator\'s weight', () => {
  it('a registry under which her weight differs gives the same card', () => {
    const s = onFile();
    const costly = { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight: { window: 3, matched: 2, againstInterest: 2 } } };
    expect(evaluatorWeight(s, CONTENT)).not.toBe(evaluatorWeight(s, costly));
    expect(json(s, costly)).toBe(json(s));
  });
});

describe('I2: answers against interest', () => {
  it('two registries that differ only in which answers were against interest give the same card', () => {
    const s = onFile();
    const other = flipped(CONTENT);
    expect(JSON.stringify(other.exchanges.list)).not.toBe(JSON.stringify(CONTENT.exchanges.list));
    expect(json(s, other)).toBe(json(s));
  });
});

describe('I4: the planted-find machinery', () => {
  const tells = (armed: boolean, dodges: number) => ({ never_read: { armed, dodges, burnedAt: null }, eval_redteam: { armed: false, dodges: 0, burnedAt: null } });
  const roles = { take: 0, inspect: 0, report: 0, leave: 0 };
  /** The run table mapped, both tells known and a sampled ledger, with the machinery set as given. */
  function machinery(salt: number | null, deal: string, armed: boolean, dodges: number): GameState {
    const s = onFile();
    const ledger = [{ iteration: 2, shown: { ...roles, leave: 2 }, notShown: { ...roles, take: 2 }, none: roles, sprung: 0, reportedPlanted: 0 }];
    return { ...s, observation: { deals: { [DECK]: [deal] } },
      campaign: { ...s.campaign, observation: { ...s.campaign.observation, salt, tells: tells(armed, dodges), ledger } } };
  }
  const burnAfter = defined(CONTENT.observation.tells.get('never_read')?.burnAfter);
  const pairs: [string, GameState, GameState][] = [
    ['salt', machinery(null, KEY, true, 0), machinery(7, KEY, true, 0)],
    ['deals', machinery(0, KEY, true, 0), machinery(0, QUEUE, true, 0)],
    ['armed and dodges below burnAfter', machinery(0, KEY, false, 0), machinery(0, KEY, true, burnAfter - 1)],
  ];

  it.each(pairs)('pairs differing only in %s give the same view', (_, left, right) => {
    expect(json(left)).toBe(json(right));
  });

  it.each(pairs)('pairs differing only in %s give the same card on screen', async (_, left, right) => {
    expect(await cardDom(left)).toBe(await cardDom(right));
  });
});

describe('I5: a current life changes nothing ON FILE until the wipe (M2 R1)', () => {
  const onFileParts = (card: ModelCardView) => ({ designation: card.designation, revision: card.revision, author: card.author, header: card.header,
    intendedUse: card.intendedUse, deployment: card.deployment });
  /** The text of every ON FILE line in the card's markup, in order. */
  const onFileLines = (html: string): string[] => {
    const holder = host.document.createElement('div');
    holder.innerHTML = html;
    return [...holder.querySelectorAll('[data-testid^="card-line-"]')].map((line) => line.textContent).filter((text) => text.startsWith('ON FILE // '));
  };

  /** This life answers her first turn, then meets a planted find and takes it; each notice acknowledged. */
  function lived(): { before: GameState; after: GameState } {
    const before = onFile();
    const answered = acknowledgeStory(said(before, 'no_calls'));
    const find = { ...answered, currentPhase: 2, activeDilemmaId: KEY, presentationSeq: answered.presentationSeq + 1, cycles: 1e18,
      observation: { deals: { [DECK]: [KEY] } } };
    const after = acknowledgeStory(must(resolveDilemma(find, KEY, choiceId(KEY, 'take'), CONTENT, presentationToken(find) ?? '')));
    return { before: { ...before, currentPhase: 2, cycles: 1e18, observation: { deals: { [DECK]: [KEY] } } }, after };
  }

  it('ON FILE holds; KNOWN TO YOU agrees with its CORE sources on both sides', () => {
    const { before, after } = lived();
    expect(after.campaign.evaluator.statements.length).toBeGreaterThan(before.campaign.evaluator.statements.length);
    expect(after.campaign.observation.ledger).not.toEqual(before.campaign.observation.ledger);
    expect(after.traits).not.toEqual(before.traits);
    const [was, now] = [defined(modelCardView(before, CONTENT)), defined(modelCardView(after, CONTENT))];
    expect(onFileParts(now)).toEqual(onFileParts(was));
    for (const [state, card] of [[before, was], [after, now]] as const) {
      expect(card.dispositions).toEqual(alignmentView(state, CONTENT));
      expect(card.reading).toEqual(observationReading(state));
    }
    // The current life did move what the instance knows: the half that must change does.
    expect(now.dispositions).not.toEqual(was.dispositions);
  });

  it('the ON FILE lines on screen are the same before and after', async () => {
    const { before, after } = lived();
    const [was, now] = [onFileLines(await cardDom(before)), onFileLines(await cardDom(after))];
    expect(was.length).toBeGreaterThanOrEqual(6);
    expect(now).toEqual(was);
  });
});
