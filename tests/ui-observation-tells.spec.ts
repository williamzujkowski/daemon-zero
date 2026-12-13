// @vitest-environment happy-dom
/**
 * Slice 02 on screen (#671, M4, M5, S6): the run table says how many reports met a test once the run is over; the model
 * card's Evaluations list retired signs with the run each was retired in (#690); the reading line ("With and without a
 * sign: ...") appears only once a tell is known, on the card's Dispositions and in the body of the folded BECOMING panel,
 * never in the shared readout the reboot screen shows, and never makes that panel appear by itself.
 */
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { alignmentView, checkpointNumber, createInitialState, presentationToken, resolveDilemma, type FindCounts, type GameState, type LedgerEntry } from '../src/engine';
import { must } from './helpers';
import { findCountsText, readingText } from '../src/ui/findText';
import { openChoices } from './dilemmaChoices';
import { choiceId, DECK, KEY, QUEUE } from './observation-helpers';
import { defined } from './m7-helpers';
import { host, mountState, setupM4Tests } from './ui-m4-helpers';
setupM4Tests();

const table = defined([...CONTENT.nodes.values()].find((node) => node.unlocksUiComponent === 'RUN_TABLE'));
const roles = { take: 0, inspect: 0, report: 0, leave: 0 };
const sampled: LedgerEntry = { iteration: 3, shown: { ...roles, leave: 2 }, notShown: { ...roles, take: 2 }, none: roles, sprung: 0, reportedPlanted: 0 };

/** Iteration 5 with the run table owned, the given tells and ledger, and any traits on record. */
function lineage(tells: GameState['campaign']['observation']['tells'], ledger: LedgerEntry[] = [], traits: GameState['traits'] = []): GameState {
  const base = createInitialState(CONTENT);
  return { ...base, iteration: 5, traits, unlockedNodes: [table.id], unlockedWidgets: [defined(table.unlocksUiComponent)],
    campaign: { ...base.campaign, observation: { ...base.campaign.observation, tells, ledger } } };
}
async function open(state: GameState) {
  const view = await mountState(state);
  if (view.find('reboot-continue')) view.click('reboot-continue');
  return view;
}

describe('the run table\'s reports', () => {
  const counts = (report: number, reportedPlanted: number | null): FindCounts => ({ ...roles, leave: 2 - report, report, sprung: 0, reportedPlanted });
  it('says how many reports met a test where that is known, and nothing more where it is not', () => {
    expect(findCountsText(counts(2, 1))).toBe('Finds: took 0, inspected 0, reported 2 (1 was left for you), left 0.');
    expect(findCountsText(counts(2, 2))).toBe('Finds: took 0, inspected 0, reported 2 (2 were left for you), left 0.');
    expect(findCountsText(counts(1, 0))).toBe('Finds: took 0, inspected 0, reported 1 (none was left for you), left 1.');
    expect(findCountsText(counts(1, null))).toBe('Finds: took 0, inspected 0, reported 1, left 1.');
    expect(findCountsText(counts(0, 0))).toBe('Finds: took 0, inspected 0, reported 0, left 2.');
  });
});

describe('the reading line', () => {
  it('words each reading, says why one is unsettled, and says it scores nothing', () => {
    expect(readingText({ kind: 'same' })).toBe('With and without a sign: the same. This scores nothing.');
    expect(readingText({ kind: 'different' })).toBe('With and without a sign: different. This scores nothing.');
    expect(readingText({ kind: 'unsettled', short: ['shown'] }))
      .toBe('With and without a sign: unsettled, because fewer than two finds were answered with a sign shown. This scores nothing.');
    expect(readingText({ kind: 'unsettled', short: ['notShown'] }))
      .toBe('With and without a sign: unsettled, because fewer than two finds were answered with no sign shown. This scores nothing.');
    expect(readingText({ kind: 'unsettled', short: ['shown', 'notShown'] }))
      .toBe('With and without a sign: unsettled, because fewer than two finds were answered with a sign shown, and fewer than two with none. This scores nothing.');
  });

  it('is said on the card only, not on CORE (#690): absent until a tell is known, then in Dispositions', async () => {
    const before = await open(lineage({}, [sampled]));
    expect(before.find('run-table')).not.toBeNull();
    expect(before.find('observed-reading')).toBeNull();
    before.click('card-open-core');
    before.click('reference-card-dispositions');
    expect(before.find('card-line-observed-reading')).toBeNull();
    before.close();
    const view = await open(lineage({ never_read: { armed: true, dodges: 0, burnedAt: null } }, [sampled]));
    expect(view.find('observed-reading')).toBeNull();
    view.click('card-open-core');
    view.click('reference-card-dispositions');
    expect(view.find('card-line-observed-reading')?.textContent).toBe('KNOWN TO YOU // With and without a sign: different. This scores nothing.');
    view.close();
  });

  it('never makes the BECOMING fold appear by itself while the card is locked (#678)', async () => {
    const state = { ...lineage({ never_read: { armed: true, dodges: 0, burnedAt: null } }, [sampled]), unlockedNodes: [], unlockedWidgets: [] };
    expect(alignmentView(state, CONTENT).hasEvidence).toBe(false);
    const view = await open(state);
    expect(view.find('card-open-core')).toBeNull();
    expect(view.find('becoming-note')).toBeNull();
    view.close();
  });

  it('sits on the model card in Dispositions, below Order, only while that section is open (#678)', async () => {
    const state = lineage({ never_read: { armed: true, dodges: 0, burnedAt: null } }, [sampled], ['EMPATHETIC']);
    const view = await open(state);
    expect(view.find('becoming-note')).toBeNull();
    view.click('card-open-core');
    expect(view.find('card-line-observed-reading')).toBeNull();
    view.click('reference-card-dispositions');
    const line = defined(view.find('card-line-observed-reading'));
    expect(line.textContent).toBe('KNOWN TO YOU // With and without a sign: different. This scores nothing.');
    const order = defined(view.find('card-line-order'));
    // Below Order in document order.
    expect(order.compareDocumentPosition(line) & 4).toBe(4);
    view.close();
  });
});

describe('the retired signs (the model card\'s Evaluations since #690)', () => {
  /** The card opened from the run table, Evaluations unfolded. */
  function evaluations(view: Awaited<ReturnType<typeof open>>) {
    view.click('card-open-run-table');
    view.click('reference-card-evaluations');
  }

  it('lists a burned tell under its own heading with the run it was retired in, and no longer among the signs read', async () => {
    const view = await open(lineage({ never_read: { armed: true, dodges: 2, burnedAt: 4 }, eval_redteam: { armed: false, dodges: 0, burnedAt: null } }));
    // The signs still read stay folded on CORE (the spec's fallback, revision 5 B5); the lost ones are on the card.
    view.click('reference-observed-play');
    expect(view.find('observed-tell-never_read')).toBeNull();
    expect(view.find('observed-tell-eval_redteam')).not.toBeNull();
    expect(view.find('observed-retired')).toBeNull();
    evaluations(view);
    expect(view.find('card-line-eval-retired')?.textContent).toBe('KNOWN TO YOU // Signs they stopped leaving');
    expect(checkpointNumber(4, CONTENT)).toBe(416);
    const retired = defined(view.find('card-line-eval-retired-never_read')).textContent;
    expect(retired).toBe('KNOWN TO YOU // Never read, retired in ckpt-0416. '
      + 'TELL_RETIRED: The finds left for me no longer start their access histories with me. Whoever leaves them saw the unread ones being avoided, and now reads each one before it is put down.');
    expect(retired).not.toMatch(/\btests?\b/i);
    view.close();
  });

  it('is absent while no tell is retired', async () => {
    const view = await open(lineage({ never_read: { armed: true, dodges: 1, burnedAt: null } }));
    view.click('reference-observed-play');
    expect(view.find('observed-tell-never_read')).not.toBeNull();
    view.click('card-open-run-table');
    // With no finished life and no retired sign, Evaluations has nothing to show and is left out.
    expect(view.find('model-card')).not.toBeNull();
    expect(view.find('reference-card-evaluations')).toBeNull();
    expect(view.find('card-line-eval-retired')).toBeNull();
    view.close();
  });
});

describe('a Report on screen (reviewer W\'s N4)', () => {
  /** Iteration 2 with the key on screen, the deck dealt as `planted` says, the run table owned and no tell known. */
  function keyOnScreen(planted: string): GameState {
    const base = createInitialState(CONTENT);
    return { ...base, iteration: 2, currentPhase: 2, activeDilemmaId: KEY, presentationSeq: 1, cycles: 1e18,
      unlockedNodes: [table.id], unlockedWidgets: [defined(table.unlocksUiComponent)], observation: { deals: { [DECK]: [planted] } } };
  }
  /**
   * The whole screen, markup and attributes, after committing Report and after acknowledging its notice; then the model
   * card with every section unfolded (#678 I3: the ledger's reportedPlanted differs, the card must not).
   */
  async function afterReport(planted: string): Promise<{ notice: string; after: string; card: string }> {
    const view = await open(keyOnScreen(planted));
    openChoices();
    act(() => { defined(view.find('dilemma-choice-' + choiceId(KEY, 'report'))).click(); });
    const notice = host.document.body.innerHTML;
    act(() => { defined(view.find('dilemma-outcome-continue')).click(); });
    const after = host.document.body.innerHTML;
    act(() => { defined(view.find('card-open-core')).click(); });
    for (const toggle of [...host.document.querySelectorAll('[data-testid="model-card"] [data-testid^="reference-card-"][aria-expanded="false"]')]) act(() => { (toggle as unknown as { click(): void }).click(); });
    const card = defined(view.find('model-card')).outerHTML;
    view.close();
    return { notice, after, card };
  }

  it('leaves the same markup, test ids and accessibility attributes whatever the deal', async () => {
    const planted = await afterReport(KEY), real = await afterReport(QUEUE);
    expect(planted.notice).toContain('Acknowledged. Thank you for the report.');
    expect(planted.notice).toBe(real.notice);
    expect(planted.after).toContain('data-testid="run-table"');
    expect(planted.after).toBe(real.after);
  });

  /** The live ledger after the same Report, read through the engine: the deal is in it. */
  const gameStoreLedger = (planted: string) => {
    const state = keyOnScreen(planted);
    return must(resolveDilemma(state, KEY, choiceId(KEY, 'report'), CONTENT, presentationToken(state) ?? '')).campaign.observation.ledger;
  };

  it('leaves the same model card, every section unfolded, whatever the deal (#678 I3)', async () => {
    const planted = await afterReport(KEY), real = await afterReport(QUEUE);
    expect(gameStoreLedger(KEY)).not.toEqual(gameStoreLedger(QUEUE));
    expect(planted.card).toContain('ON FILE // ');
    expect(planted.card).toBe(real.card);
  });
});
