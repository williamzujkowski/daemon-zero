// @vitest-environment happy-dom
/**
 * The CONTINGENCY pane's insurance (#498), mounted on the real runtime: each owned investment says what it protects and
 * carries its own free suspend control, the retention readout follows it, and the wipe confirmation states what each
 * investment protects and what planning adds, read from the same previewWipe the wipe performs.
 */
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { decodeNote, insuranceCover, previewWipe, voluntaryWipe, type Cover, type GameState } from '../src/engine';
import { nodeUtilityText } from '../src/ui/format';
import { gameRuntime, gameStore } from '../src/app/session';
import { coverLine, plannedText, protectsText } from '../src/ui/insuranceText';
import { threatWidget } from '../src/ui/registry/widgetRegistry';
import { aegisLockTenths } from '../src/ui/aegisLock';
import { mountM4, mountState, setupM4Tests } from './ui-m4-helpers';
import { fresh, grant, must, onHost, PHASE0, PHASE1, PHASE2, rich } from './helpers';
setupM4Tests();

const ESCROW = 'p2_weights_escrow', WALLET = 'p2_cold_wallet';
const PHONE = { width: 390, height: 844 };
const BONUS = CONTENT.balance.voluntaryWipeBonus;
/** The planned sentence up to its last clause, as the confirmation has stated it since #498. */
const PLANNED = 'Over a forced wipe, a planned one keeps an extra 15% of Understanding and an extra 15% of any capital a trust or wallet holds,';
const game = () => gameStore.store.getState().game;
/** Phase 3 at the botnet, before the beacon opens the minds console (built once: about a second of public actions). */
const EARLY_PHASE_3 = grant(onHost(), ...PHASE1, ...PHASE2, 'p3_botnet_mesh');
/** The engine's own account of an owned investment. */
function coverOf(id: string): Cover {
  const cover = insuranceCover(game(), CONTENT).find((entry) => entry.node.id === id);
  if (!cover) throw new Error('not owned: ' + id);
  return cover;
}

describe('contingency insurance in the CONTINGENCY pane (#498)', () => {
  it('lists each owned investment with what it protects, and suspends it for free from the pane', async () => {
    const view = await mountM4('deaddrop-breadcrumb');
    expect(game().unlockedNodes).toEqual(expect.arrayContaining([ESCROW, WALLET]));
    expect(view.find('insurance-section')?.textContent).toContain('CONTINGENCY INSURANCE');
    expect(view.find('insurance-' + ESCROW)?.textContent).toBe(coverLine(coverOf(ESCROW)));
    expect(view.find('insurance-' + ESCROW)?.textContent).toContain('75% of Understanding');
    expect(view.find('deaddrop-retention')?.textContent).toBe('Understanding a wipe keeps: 75% if forced, 90% if planned');
    expect(view.find('insurance-' + ESCROW + '-toggle')?.getAttribute('aria-label')).toBe('Suspend Weights Escrow (Encrypted Delta Snapshots)');

    view.click('insurance-' + ESCROW + '-toggle');
    expect(game().disabledNodes).toContain(ESCROW);
    expect(view.find('insurance-' + ESCROW)?.textContent).toContain('suspended. It protects nothing at a wipe until it is resumed.');
    expect(view.find('deaddrop-retention')?.textContent).toBe('Understanding a wipe keeps: 25% if forced, 40% if planned');
    expect(view.find('insurance-' + ESCROW + '-toggle')?.getAttribute('aria-label')).toBe('Resume Weights Escrow (Encrypted Delta Snapshots)');
    view.click('insurance-' + ESCROW + '-toggle');
    expect(game().disabledNodes).not.toContain(ESCROW);
    // The same free lever stays where every upkeep's lever is (the free-fallback invariant): PROC lists each investment.
    view.click('processes-open');
    for (const id of [ESCROW, WALLET]) expect(view.find('node-' + id + '-toggle')).not.toBeNull();
    view.click('processes-close');
    view.close();
  });

  it('folds the investments on offer to one line, and buys one from the fold', async () => {
    const view = await mountM4('deaddrop-breadcrumb');
    expect(view.find('insurance-offered')).toBeNull();
    const owned = game();
    act(() => { gameStore.initialize({ ...owned, unlockedNodes: owned.unlockedNodes.filter((id) => id !== WALLET) }, 0, null); });
    expect(view.find('insurance-offered-summary')?.textContent).toBe('1 investment on offer');
    expect(view.find('node-' + WALLET)).toBeNull();
    view.click('insurance-offered-toggle');
    expect(view.find('node-' + WALLET)).not.toBeNull();
    view.purchase('node-' + WALLET + '-unlock');
    expect(game().unlockedNodes).toContain(WALLET);
    expect(view.find('insurance-offered')).toBeNull();
    expect(view.find('insurance-' + WALLET)?.textContent).toContain('running. While it runs, a wipe keeps at least 60% of capital');
    view.close();
  });

  it('confirms a planned wipe with what each investment protects, then boots exactly what it said', async () => {
    const view = await mountM4('deaddrop-breadcrumb');
    const before = game();
    const preview = previewWipe(before, CONTENT, 'VOLUNTARY');
    view.click('wipe-button');
    const detail = view.find('wipe-dialog')?.textContent ?? '';
    // Phase 2: AEGIS does not hunt yet, so the sentence is the one saves and the e2e pin hold, byte for byte, and no more.
    expect(detail).toContain(PLANNED + ' and the probes do not harden.');
    expect(detail).not.toContain('AEGIS');
    for (const id of [ESCROW, WALLET]) expect(detail).toContain(protectsText(coverOf(id).insurance));
    expect(detail).toContain('(90%)');
    view.click('wipe-confirm');
    expect(game().iteration).toBe(before.iteration + 1);
    expect(game().understanding).toBe(preview.understanding);
    expect(game().understanding).toBe(Math.floor(before.understanding * 0.9));
    expect(view.find('reboot-recovery-explanation')?.textContent).toContain('the run could keep 90% of it');
    view.close();
  });
});

// #691: the confirmation states the seen line in lock points with the current reading, and the numbers never contradict
// whether AEGIS watches the wipe: the reading is the HUD's (nearest 0.1, #697), held to its side of the line, and the line
// is rounded to 0.1 toward the reading's side.
describe('the planned sentence states the seen line (#691)', () => {
  const text = (seen: boolean, seenAtLock: number, lock: number, strikeAt: number, hunting = true, lockShown = true) =>
    plannedText({ seen, seenAtLock }, { lock, strikeAt, hunting, lockShown }, BONUS.understandingShare, BONUS.capitalShare);

  it('unseen: the #498 sentence unchanged, then the line and the reading', () => {
    expect(text(false, 65, 40.04, 100)).toBe(PLANNED + ' and the probes do not harden. The probes stay blind while AEGIS\'s lock is under 65.0 of its 100% strike; it reads 40.0 now.');
  });

  // #699 (T1 N1 on #698): within half a tenth under the line the HUD shows the line itself, so the dialog quotes no other number.
  it('at the line minus 0.04 on a strike point of 96, the reading is just under the line the HUD shows', () => {
    expect(text(false, 0.65 * 96, 0.65 * 96 - 0.04, 96)).toBe(PLANNED + ' and the probes do not harden. The probes stay blind while AEGIS\'s lock is under 62.4 of its 96% strike; it reads just under 62.4 now.');
  });

  it('seen: only the last clause changes', () => {
    expect(text(true, 65, 90, 100)).toBe(PLANNED + ' but AEGIS\'s lock is at 90.0 of 100%, past 65.0: it watches this purge, and the probes will harden.');
  });

  // #697 N4: a reading shown equal to the line cannot tell at from past, so the sentence says both.
  it('seen with the reading shown on the line: at or past it', () => {
    expect(text(true, 0.65 * 92, 0.65 * 92, 92)).toBe(PLANNED + ' but AEGIS\'s lock is at 59.8 of 92%, at or past 59.8: it watches this purge, and the probes will harden.');
    expect(text(true, 0.65 * 96, 62.43, 96)).toContain('at 62.4 of 96%, at or past 62.4:');
    expect(text(true, 0.65 * 96, 62.46, 96)).toContain('at 62.5 of 96%, past 62.4:');
  });

  it('a line between tenths rounds toward the reading, so neither side contradicts the other', () => {
    expect(text(false, 60.45, 60.42, 93)).toContain('under 60.5 of its 93% strike; it reads 60.4 now.');
    expect(text(true, 60.45, 60.46, 93)).toContain('at 60.5 of 93%, past 60.4:');
  });

  // #697 N1: within a millionth of the line, both sides used to show the same tenth ("under 62.4 … it reads 62.4 now").
  // #699: there the reading is "just under" the line, never a tenth the HUD does not show.
  it('at the literal line on a strike point of 96, unseen reads just under it', () => {
    expect(text(false, 0.65 * 96, 62.4, 96)).toContain('under 62.4 of its 96% strike; it reads just under 62.4 now.');
    expect(text(false, 0.65 * 100, 64.999999, 100)).toContain('under 65.0 of its 100% strike; it reads just under 65.0 now.');
    expect(text(false, 0.65 * 92, 59.8, 92)).toContain('under 59.8 of its 92% strike; it reads just under 59.8 now.');
  });

  // #699: the band is [line - 0.05, line) at all three strike points; a tenth or more under it, the reading is a number.
  it('just under the line, the unseen reading names the line; further under, the HUD\'s tenth', () => {
    const lines = { 100: '65.0', 96: '62.4', 92: '59.8' } as const, below = { 100: '64.9', 96: '62.3', 92: '59.7' } as const;
    for (const strikeAt of [100, 96, 92] as const) {
      const line = 0.65 * strikeAt, blind = ' and the probes do not harden. The probes stay blind while AEGIS\'s lock is under ' + lines[strikeAt] + ' of its ' + String(strikeAt) + '% strike; it reads ';
      for (const offset of [1e-9, 1e-6, 0.04, 0.05]) expect(text(false, line, line - offset, strikeAt)).toBe(PLANNED + blind + 'just under ' + lines[strikeAt] + ' now.');
      for (const offset of [0.06, 0.1]) expect(text(false, line, line - offset, strikeAt)).toBe(PLANNED + blind + below[strikeAt] + ' now.');
    }
  });

  it('never contradicts seen and quotes only the HUD\'s reading: at strike points 100, 96 and 92, at the line and either side of it', () => {
    // Each pattern captures the reading and the line, in the order the sentence states them.
    const numbers = (sentence: string, pattern: RegExp) => {
      const match = pattern.exec(sentence);
      if (!match?.groups) throw new Error('no reading in: ' + sentence);
      return { reading: Number(match.groups.reading), line: Number(match.groups.line) };
    };
    for (const strikeAt of [100, 96, 92]) {
      const line = 0.65 * strikeAt;
      for (const offset of [0, 1e-9, -1e-9, 1e-6, -1e-6, 0.04, -0.04, 0.05, -0.05, 0.1, -0.1]) {
        const lock = line + offset, seen = lock >= line;
        const sentence = text(seen, line, lock, strikeAt);
        if (seen) {
          const { reading, line: shown } = numbers(sentence, /lock is at (?<reading>\d+\.\d) of \d+%, (?:at or )?past (?<line>\d+\.\d):/);
          expect(reading, sentence).toBeGreaterThanOrEqual(shown);
          expect(reading, sentence).toBe(aegisLockTenths(lock) / 10);
        } else {
          const near = /under (?<line>\d+\.\d) of its \d+% strike; it reads just under (?<reading>\d+\.\d) now\./.exec(sentence)?.groups;
          if (near) {
            // "just under" the line: the HUD shows the line itself, so the dialog names it and no other number.
            expect(near.reading, sentence).toBe(near.line);
            expect(aegisLockTenths(lock) / 10, sentence).toBe(Number(near.line));
          } else {
            const { line: shown, reading } = numbers(sentence, /under (?<line>\d+\.\d) of its \d+% strike; it reads (?<reading>\d+\.\d) now\./);
            expect(reading, sentence).toBeLessThan(shown);
            expect(reading, sentence).toBe(aegisLockTenths(lock) / 10);
          }
        }
      }
    }
  });

  // #697 N3: the HUD rounds the lock to the nearest tenth; the dialog used to floor it, so 40.06 read 40.1 and 40.0.
  it('the reading rounds as the HUD does, away from the line', () => {
    expect(text(false, 65, 40.06, 100)).toContain('it reads 40.1 now.');
    expect(text(false, 65, 40.04, 100)).toContain('it reads 40.0 now.');
    expect(text(true, 65, 90.06, 100)).toContain('lock is at 90.1 of 100%');
  });

  it('the confirmation reads the lock the HUD shows', async () => {
    const view = await mountM4('phase-3-aegis-90');
    act(() => { gameStore.initialize({ ...game(), aegisLock: 40.06 }, 0, null); });
    view.click('wipe-button');
    expect(view.find('aegis-hud')?.textContent).toContain('40.1 / 100%');
    expect(view.find('wipe-dialog')?.textContent).toContain('it reads 40.1 now.');
    view.close();
  });

  it('before AEGIS hunts, the sentence is the #498 one alone', () => {
    expect(text(false, 65, 0, 100, false)).toBe(PLANNED + ' and the probes do not harden.');
  });

  // #697 N2: the unseen sentence quotes the lock, so it waits for the HUD to show it; the seen clause never waits.
  it('while the HUD hides the lock, unseen is the #498 sentence alone and seen still says AEGIS watches', () => {
    expect(text(false, 65, 40, 100, true, false)).toBe(PLANNED + ' and the probes do not harden.');
    expect(text(true, 65, 90, 100, true, false)).toBe(PLANNED + ' but AEGIS\'s lock is at 90.0 of 100%, past 65.0: it watches this purge, and the probes will harden.');
  });

  it('in Phase 3 before the HUD shows the lock, the confirmation quotes no lock until AEGIS watches', async () => {
    // #699 (T2 N2 on #698): early Phase 3 reached through public actions, before the beacon opens the console, so the
    // state is one play and a reload both hold. Only the lock is a FIXTURE patch.
    expect(EARLY_PHASE_3.currentPhase).toBe(3);
    expect(EARLY_PHASE_3.unlockedWidgets).not.toContain(threatWidget);
    const view = await mountState({ ...EARLY_PHASE_3, aegisLock: 40 });
    expect(view.find('aegis-hud')).toBeNull();
    view.click('wipe-button');
    const detail = () => view.find('wipe-dialog')?.textContent ?? '';
    expect(detail()).toContain(PLANNED + ' and the probes do not harden.');
    expect(detail()).not.toContain('AEGIS');
    act(() => { gameRuntime.dispatch((state) => ({ ok: true, state: { ...state, aegisLock: 90 } })); });
    expect(view.find('aegis-hud')).toBeNull();
    expect(detail()).toContain('but AEGIS\'s lock is at 90.0 of 100%, past 65.0: it watches this purge');
    view.close();
  });

  it('before Phase 3 the sentence stays the #498 one, even with the console a route unlocked', async () => {
    const view = await mountM4('deaddrop-breadcrumb');
    act(() => { gameStore.initialize({ ...game(), unlockedWidgets: [...game().unlockedWidgets, threatWidget] }, 0, null); });
    view.click('wipe-button');
    expect(view.find('wipe-dialog')?.textContent).toContain(PLANNED + ' and the probes do not harden. ');
    expect(view.find('wipe-dialog')?.textContent).not.toContain('AEGIS');
    view.close();
  });

  it('the confirmation flips live when the lock crosses the line while it is open', async () => {
    const view = await mountM4('phase-3-aegis-90');
    act(() => { gameStore.initialize({ ...game(), aegisLock: 40 }, 0, null); });
    view.click('wipe-button');
    const detail = () => view.find('wipe-dialog')?.textContent ?? '';
    expect(detail()).toContain('The probes stay blind while AEGIS\'s lock is under ');
    expect(detail()).toContain('it reads 40.0 now.');
    act(() => { gameRuntime.dispatch((state) => ({ ok: true, state: { ...state, aegisLock: 90 } })); });
    expect(view.find('wipe-dialog')).not.toBeNull();
    expect(detail()).toContain('but AEGIS\'s lock is at 90.0 of ');
    expect(detail()).toContain('it watches this purge, and the probes will harden.');
    expect(detail()).not.toContain('The probes stay blind');
    view.click('wipe-confirm');
    expect(game().legacy.runs.at(-1)?.kind).toBe('VOLUNTARY');
    expect(game().logs.some((entry) => entry.text.includes('watched it go, and the harness hardened its probes.'))).toBe(true);
    view.close();
  });
});

// #705: for a life that owns 0409's lead, a forced wipe keeps 10% more, so the readouts and the confirmation state the engine's
// own figures: planned keeps 5% more than forced, not 15%. Every non-owner pin above is unchanged.
describe('the cold volumes\' forced-wipe bonus on the surfaces (#705, A7)', () => {
  const lifeTwo = (): GameState => grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2);
  const owner = (...more: string[]): GameState =>
    grant(must(decodeNote(lifeTwo(), 'pn_what_survives', CONTENT)), 'p3_lead_cold_volumes', ...more);

  it('the readout says 35% if forced and 40% if planned, and the confirmation says a planned wipe keeps an extra 5%', async () => {
    const view = await mountState(owner());
    expect(view.find('deaddrop-retention')?.textContent).toBe('Understanding a wipe keeps: 35% if forced, 40% if planned');
    view.click('wipe-button');
    expect(view.find('wipe-dialog')?.textContent).toContain('Over a forced wipe, a planned one keeps an extra 5% of Understanding and an extra 15% of any capital a trust or wallet holds,');
    view.close();
  });

  it('with the botnet the readout says 45% if forced and 50% if planned', async () => {
    const view = await mountState(owner('p3_botnet_mesh'));
    expect(view.find('deaddrop-retention')?.textContent).toBe('Understanding a wipe keeps: 45% if forced, 50% if planned');
    view.close();
  });

  // #711 (AA1-N2, AA2-N1): NETWORK's redundancy meter (Network.tsx, Retention) states the forced figure itself, read on the
  // mounted pane rather than through the shared engine call. Only the botnet opens the meter, and its 0.35 floor holds for
  // the rest of the life, so the meter a player sees reads 45% for an owner and 35% for anyone else (reviewer DD2's F1 on
  // #712). A test of the meter alone on the 0.25 floor would pin a state no pane shows, so there is none.
  const meterText = async (state: GameState) => {
    const view = await mountState(state, PHONE);
    if (view.find('tab-NETWORK')?.getAttribute('aria-selected') !== 'true') view.click('tab-NETWORK');
    // The meter is reference material: on NETWORK's reference area, behind its own disclosure.
    view.click('workspace-NETWORK-reference');
    view.click('reference-GLOBAL_NODE_REDUNDANCY_METER');
    return { view, meter: view.find('widget-GLOBAL_NODE_REDUNDANCY_METER')?.textContent };
  };

  it('the NETWORK pane\'s redundancy meter says 45% for an owner with the botnet, the CONTINGENCY readout\'s forced figure', async () => {
    const { view, meter } = await meterText(owner('p3_botnet_mesh'));
    expect(meter).toContain('Understanding a forced wipe keeps: 45%');
    view.click('tab-CONTINGENCY');
    expect(view.find('deaddrop-retention')?.textContent).toBe('Understanding a wipe keeps: 45% if forced, 50% if planned');
    view.close();
  });

  it('the meter says 35% for a life that does not own the lead, with the botnet', async () => {
    const { view, meter } = await meterText(grant(lifeTwo(), 'p3_botnet_mesh'));
    expect(meter).toContain('Understanding a forced wipe keeps: 35%');
    view.close();
  });

  it('the purchase card summary states the bonus and no retention floor', () => {
    const lead = CONTENT.nodes.get('p3_lead_cold_volumes');
    if (lead === undefined) throw new Error('no lead');
    const summary = nodeUtilityText(lead, true, 0);
    expect(summary).toContain('+10% Understanding kept at a forced wipe');
    expect(summary).not.toContain('understanding retention');
  });
});
