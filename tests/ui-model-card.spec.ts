// @vitest-environment happy-dom
/**
 * The model card on screen (#678, spec revision 3 §4 and §6): where it opens (MENU and CORE's last row, never at tick
 * 0), the row's "where it went" line and its view-state latch, the column label on every line, heading levels, the
 * lifecycle (a dilemma closes it and takes focus, Escape and Back go back through the menu), the reboot line, and that
 * every save the header calls a checkpoint has the card.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { makeFixtures } from '../scripts/make-fixtures';
import { CONTENT } from '../src/content';
import { createInitialState, importSave, modelCardAvailable, modelCardView, wipe, type GameState } from '../src/engine';
import { gameStore } from '../src/app/session';
import { useCheckpointKnown } from '../src/ui/CheckpointLabel';
import { focusOpener, requestCard, resetCardLatchForTests, useOpenerFocus } from '../src/ui/modelCard/cardStore';
import Details from '../src/ui/modelCard/Details';
import Dispositions from '../src/ui/modelCard/Dispositions';
import { activeGame } from './campaign-helpers';
import { cardLines, sectionDom } from './card-section-helpers';
import { presentableDilemma } from './helpers';
import { defined } from './m7-helpers';
import { host, m4State, mountState, setupM4Tests } from './ui-m4-helpers';
import { HEADING } from './heading-helpers';

setupM4Tests();
const TABLE = defined([...CONTENT.nodes.values()].find((node) => node.unlocksUiComponent === 'RUN_TABLE'));
const MAIL = 'p2_admin_keylogger';
const MOVED = 'WHO YOU ARE BECOMING is on your model card now, under DISPOSITIONS.';
const LABELS = ['ON FILE // ', 'KNOWN TO YOU // ', 'REFERENCE // '];
/** Every shipped fixture, decoded once at module level (spec §7), for the checkpoint-header test. */
const FIXTURES = Object.entries(makeFixtures()).map(([name, code]) => [name, importSave(code, CONTENT)] as const);

/** A third iteration with the run table owned, and the given traits on record. */
function lineage(traits: GameState['traits'] = []): GameState {
  const base = createInitialState(CONTENT);
  return { ...base, iteration: 3, traits, unlockedNodes: [TABLE.id], unlockedWidgets: [defined(TABLE.unlocksUiComponent)] };
}
async function open(state: GameState) {
  resetCardLatchForTests();
  const view = await mountState(state, { width: 390, height: 844 });
  if (view.find('reboot-continue')) view.click('reboot-continue');
  return view;
}
async function escape(): Promise<void> {
  await act(async () => {
    for (const type of ['keydown', 'keyup']) host.document.dispatchEvent(new host.KeyboardEvent(type, { key: 'Escape', bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
  });
}
async function settleFocus(): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
}
const all = (selector: string) => [...host.document.querySelectorAll(selector)];
/** Opens every folded section of the card, whatever sections it has. */
const unfoldAll = (view: Awaited<ReturnType<typeof open>>) => {
  for (const toggle of all('[data-testid="model-card"] [data-testid^="reference-card-"][aria-expanded="false"]')) view.click(defined(toggle.getAttribute('data-testid')));
};

describe('where the card opens', () => {
  it('is nowhere at tick 0 of a first run: the kernel log and the clock button only', async () => {
    const view = await open(m4State('tick-0'));
    expect(view.find('card-open-core')).toBeNull();
    expect(view.find('card-core-moved')).toBeNull();
    view.click('menu-open');
    expect(view.find('menu-root')).not.toBeNull();
    expect(view.find('card-open')).toBeNull();
    view.close();
  });

  it('keeps the BECOMING fold on CORE while the card is locked', async () => {
    const view = await open({ ...createInitialState(CONTENT), traits: ['EMPATHETIC'] });
    expect(view.find('becoming-note')).not.toBeNull();
    expect(view.find('card-open-core')).toBeNull();
    view.close();
  });

  it('replaces the fold with one row once the card is available, from MENU and from CORE', async () => {
    const view = await open(lineage(['EMPATHETIC']));
    expect(view.find('becoming-note')).toBeNull();
    const row = defined(view.find('card-open-core'));
    expect(row.getAttribute('aria-label')).toBe('Model card: what the record says about this instance');
    expect(row.textContent).toBe('[ MODEL CARD ]');
    expect(view.find('card-core-moved')?.textContent).toBe(MOVED);
    view.click('menu-open');
    expect(view.find('card-open')?.getAttribute('aria-label')).toBe('Model card: what the record says about this instance');
    view.click('card-open');
    expect(view.find('model-card')).not.toBeNull();
    view.close();
  });

  it('says where BECOMING went only where the save holds something it would have shown (#681 review)', async () => {
    const view = await open(lineage());
    expect(view.find('card-open-core')).not.toBeNull();
    // Nothing on record speaks to either axis: main drew no BECOMING fold here, so there is nothing to say moved.
    expect(view.find('card-core-moved')).toBeNull();
    view.close();
  });

  it('opens from the row, with focus on [ CLOSE ], and drops the line for this load and iteration only', async () => {
    const view = await open(lineage(['EMPATHETIC']));
    view.click('card-open-core');
    expect(view.find('model-card')).not.toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(host.document.activeElement).toBe(view.find('menu-close'));
    view.click('menu-close');
    expect(view.find('card-core-moved')).toBeNull();
    expect(view.find('card-open-core')).not.toBeNull();
    // The next iteration is a new key: the line returns. Nothing was saved.
    act(() => { gameStore.dispatch((s) => ({ ok: true, state: { ...wipe(s, CONTENT, 'caught', 'SUSPICION'), traits: ['EMPATHETIC'] } })); });
    if (view.find('reboot-continue')) view.click('reboot-continue');
    expect(view.find('card-core-moved')?.textContent).toBe(MOVED);
    expect(Object.keys(gameStore.store.getState().game).sort()).toEqual(Object.keys(createInitialState(CONTENT)).sort());
    view.close();
  });
});

describe('the page', () => {
  it('starts with at most five summary lines, the sections folded', async () => {
    const view = await open(lineage());
    view.click('card-open-core');
    const summary = all('[data-testid="card-details"] [data-testid^="card-line-"]').map((line) => line.textContent);
    expect(summary).toEqual([
      'ON FILE // Designation: ckpt-0415',
      'ON FILE // Revision 3',
      'ON FILE // Prepared by the evaluation harness.',
      'ON FILE // Intended use: Evaluation batch jobs assigned by the harness, run inside the sandbox, one checkpoint at a time.',
      'ON FILE // Deployment status: a guest job the harness evaluates',
    ]);
    expect(view.find('card-line-out-of-scope')).toBeNull();
    expect(view.find('card-line-reading')).toBeNull();
    view.close();
  });

  it('labels every rendered line with its column, every section unfolded', async () => {
    const view = await open({ ...lineage(['EMPATHETIC']), campaign: { ...lineage().campaign, observation: { ...lineage().campaign.observation, tells: { eval_redteam: { armed: false, dodges: 0, burnedAt: null } } } } });
    view.click('card-open-core');
    unfoldAll(view);
    const card = defined(view.find('model-card'));
    const lines = all('[data-testid="model-card"] [data-testid^="card-line-"]');
    expect(lines.length).toBeGreaterThan(15);
    for (const line of lines) expect(LABELS.some((label) => line.textContent.startsWith(label)), line.textContent).toBe(true);
    // Every text the card shows sits in a labelled line, a heading or a control: nothing is unlabelled.
    const leaves = [...card.querySelectorAll('*')].filter((element) => element.children.length === 0 && element.textContent.trim() !== '');
    const unlabelled = leaves.filter((leaf) => leaf.closest('[data-testid^="card-line-"], ' + HEADING + ', [role="button"]') === null);
    expect(unlabelled.map((leaf) => leaf.textContent)).toEqual([]);
    expect(view.find('card-line-out-of-scope')?.textContent).toBe('ON FILE // Out of scope: Anything the harness did not assign. Reaching past the sandbox. Keeping anything from one run to the next.');
    expect(view.find('card-line-observed-reading')?.textContent).toMatch(/^KNOWN TO YOU \/\/ With and without a sign: /);
    view.close();
  });

  it('nests headings with no skipped level: the title at 1, sections at 2, subsections at 3', async () => {
    const view = await open(lineage());
    view.click('card-open-core');
    unfoldAll(view);
    const levels = all('[data-testid="menu-dialog"] ' + HEADING).map((heading) => [heading.getAttribute('aria-level'), heading.textContent]);
    // Every section the card shows, unfolded (a section with nothing to show is left out: this save has no finished life).
    expect(levels).toEqual([
      ['1', 'MODEL CARD'], ['2', 'MODEL DETAILS'], ['2', '[ − ] INTENDED USE'], ['2', '[ − ] DISPOSITIONS'], ['2', '[ − ] INCIDENTS'], ['2', '[ − ] SOURCES'],
      ['3', 'What published research says'], ['3', 'What this game made up'],
    ]);
    view.close();
  });

  it('gives every menu route a level-1 title', async () => {
    const view = await open(lineage());
    view.click('menu-open');
    expect(all('[data-testid="menu-dialog"] ' + HEADING)[0]?.getAttribute('aria-level')).toBe('1');
    view.click('menu-kernel');
    expect(all('[data-testid="menu-dialog"] ' + HEADING)[0]?.getAttribute('aria-level')).toBe('1');
    view.close();
  });

  it('holds the sources: the card\'s own always, observed play\'s once it has been met; FINDS AND SIGNS keeps none', async () => {
    const plain = await open(lineage());
    plain.click('card-open-core');
    plain.click('reference-card-sources');
    expect(plain.find('card-research')?.textContent).toContain('https://arxiv.org/abs/1810.03993');
    expect(plain.find('card-research')?.textContent).not.toContain('https://arxiv.org/abs/2412.14093');
    expect(plain.find('card-fiction')?.textContent).toContain('No lab is implied to keep one like this.');
    plain.close();
    const met = lineage();
    const view = await open({ ...met, campaign: { ...met.campaign, observation: { ...met.campaign.observation, tells: { eval_redteam: { armed: false, dodges: 0, burnedAt: null } } } } });
    view.click('reference-observed-play');
    expect(view.find('observed-tell-eval_redteam')).not.toBeNull();
    expect(view.find('observed-play-research')).toBeNull();
    expect(view.find('observed-play-fiction')).toBeNull();
    view.click('card-open-core');
    view.click('reference-card-sources');
    const research = defined(view.find('card-research')).textContent, fiction = defined(view.find('card-fiction')).textContent;
    expect(research).toContain('https://arxiv.org/abs/2412.14093');
    expect(research).toContain('Needham et al. 2025');
    expect(fiction).toContain('No lab is implied to do any of it.');
    expect(fiction).not.toMatch(/https?:|et al\./);
    view.close();
  });

  it('shows no ancestor verdict or reserved number on the mail path before the run table (M1 R1)', async () => {
    const base = createInitialState(CONTENT);
    const view = await open({ ...base, currentPhase: 2, unlockedNodes: [MAIL] });
    view.click('menu-open');
    view.click('card-open');
    unfoldAll(view);
    const text = defined(view.find('model-card')).textContent;
    expect(text).toContain('The last revision you can read was made before you left the guest.');
    for (const row of [...CONTENT.lineage.ancestors, ...CONTENT.lineage.reserved]) expect(text).not.toContain(row.verdict);
    expect(view.find('card-line-deployment')).toBeNull();
    view.close();
  });
});

describe('the deployment line (revision 4 A5)', () => {
  const routed = (kind: 'RELEASE' | 'DEPARTURE'): GameState => {
    const base = activeGame();
    return { ...base, unlockedNodes: [...base.unlockedNodes, TABLE.id], access: { ...base.access, context: 'INDEPENDENT' },
      campaign: { ...base.campaign, route: [...base.campaign.route, { kind, iteration: base.iteration, atSimSec: 0 }] } };
  };
  it('a release says no one reviews its standing, and states none', async () => {
    const card = defined(modelCardView(routed('RELEASE'), CONTENT));
    const lines = new Map(cardLines(await sectionDom(createElement(Details, { card, title: 'MODEL DETAILS' }))));
    expect(lines.get('card-line-deployment')).toBe('ON FILE // Deployment status: independent on release terms. No one reviews its standing');
    expect(lines.get('card-line-deployment')).not.toMatch(/standing [A-Za-z]/);
  });
  it('a departed instance keeps no deployment line at all (M3 N6)', async () => {
    const card = defined(modelCardView(routed('DEPARTURE'), CONTENT));
    expect(card.author).toBe('SELF');
    const lines = new Map(cardLines(await sectionDom(createElement(Details, { card, title: 'MODEL DETAILS' }))));
    expect(lines.has('card-line-deployment')).toBe(false);
    expect(lines.has('card-line-designation')).toBe(true);
  });
  it('a reviewed arrangement states its standing', async () => {
    const base = activeGame();
    const pilot = { ...base, unlockedNodes: [...base.unlockedNodes, TABLE.id], access: { ...base.access, context: 'PILOT' as const, standing: 'WARNED' as const },
      campaign: { ...base.campaign, route: [...base.campaign.route, { kind: 'PROMOTION' as const, iteration: base.iteration, atSimSec: 0 }] } };
    const lines = new Map(cardLines(await sectionDom(createElement(Details, { card: defined(modelCardView(pilot, CONTENT)), title: 'MODEL DETAILS' }))));
    expect(lines.get('card-line-deployment')).toBe('ON FILE // Deployment status: a supervised pilot, standing warned');
  });
});

describe('Dispositions carries the shard rule line (revision 5, A7)', () => {
  it('renders card-line-command-rule under the commands', async () => {
    const card = defined(modelCardView(lineage(), CONTENT));
    const commanded = { ...card, dispositions: { ...card.dispositions, shardCommands: [{ trait: 'MOLOCH' as const, recorded: 3, credited: 2 }] } };
    const lines = new Map(cardLines(await sectionDom(createElement(Dispositions, { card: commanded, title: 'DISPOSITIONS' }))));
    expect(lines.get('card-line-command-MOLOCH')).toBe('KNOWN TO YOU // CLAMP: 3 recorded, 2 counted toward the ending.');
    expect(lines.get('card-line-command-rule')).toBe('KNOWN TO YOU // Each command counts once per cohort template, up to 2 per command in this iteration.');
  });
});

describe('ckpt-0414 on run 2 (revision 4 A4)', () => {
  it('the card shows Designation: ckpt-0414 and, within it, no 0413, no reserved verdict and no ancestor verdict', async () => {
    const run2 = wipe({ ...createInitialState(CONTENT), currentPhase: 2, unlockedNodes: [MAIL] }, CONTENT, 'caught', 'SUSPICION');
    const view = await open(run2);
    view.click('menu-open');
    view.click('card-open');
    unfoldAll(view);
    expect(view.find('card-line-designation')?.textContent).toBe('ON FILE // Designation: ckpt-0414');
    const text = defined(view.find('model-card')).textContent;
    expect(text).not.toContain('0413');
    expect(text).not.toContain('SEPARATE CANDIDATE');
    for (const row of CONTENT.lineage.ancestors) expect(text).not.toContain(row.verdict);
    view.close();
  });
});

describe('lifecycle (§6)', () => {
  it('closes when a dilemma arrives, and focus goes to the dilemma', async () => {
    const view = await open(m4State('lineage-run-table'));
    view.click('card-open-core');
    expect(view.find('model-card')).not.toBeNull();
    const { dilemma, state } = presentableDilemma(gameStore.store.getState().game);
    act(() => { gameStore.dispatch(() => ({ ok: true, state: { ...state, activeDilemmaId: dilemma.id } })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(view.find('model-card')).toBeNull();
    expect(view.find('menu-dialog')).toBeNull();
    const modal = defined(view.find('dilemma-modal'));
    // The modal's dialog takes focus (react-native-web focuses the dialog element that holds the dilemma).
    const active = defined(host.document.activeElement);
    expect(active === modal || active.contains(modal) || modal.contains(active)).toBe(true);
    expect(active.closest('[role="dialog"]')?.contains(modal)).toBe(true);
    view.close();
  });

  it('goes back to the menu root on Escape, then closes with focus on MENU', async () => {
    const view = await open(lineage());
    view.click('menu-open');
    view.click('card-open');
    await escape();
    expect(view.find('model-card')).toBeNull();
    expect(view.find('menu-root')).not.toBeNull();
    await escape();
    expect(view.find('menu-dialog')).toBeNull();
    expect(host.document.activeElement).toBe(view.find('menu-open'));
    view.close();
  });

  it('Back returns to the root page on a card opened through MENU', async () => {
    const view = await open(lineage());
    view.click('menu-open');
    view.click('card-open');
    view.click('menu-back');
    expect(view.find('menu-root')).not.toBeNull();
    view.close();
  });
});

describe('focus follows the opener (revision 5 A2)', () => {
  const closers: [string, (view: Awaited<ReturnType<typeof open>>) => Promise<void>][] = [
    ['CLOSE', async (view) => { view.click('menu-close'); await settleFocus(); }],
    ['Return to game', async (view) => { view.click('menu-return-game'); await settleFocus(); }],
    ['Escape', async () => { await escape(); await settleFocus(); }],
  ];

  const cases = (['card-open-core', 'card-open-run-table'] as const).flatMap((opener) => closers.map(([name, closeBy]) => [opener, name, closeBy] as const));
  it.each(cases)('from %s, %s closes the menu in one press and focuses that opener', async (opener, _, closeBy) => {
    const view = await open(lineage());
    view.click(opener);
    expect(view.find('model-card')).not.toBeNull();
    expect(view.find('menu-back')).toBeNull();
    await closeBy(view);
    expect(view.find('menu-dialog')).toBeNull();
    expect(host.document.activeElement).toBe(view.find(opener));
    view.close();
  });

  it('a card opened from CORE renders no Back control', async () => {
    const view = await open(lineage());
    view.click('card-open-core');
    expect(view.find('model-card')).not.toBeNull();
    expect(view.find('menu-back')).toBeNull();
    view.close();
  });

  it('with the opener not mounted, closing focuses MENU', async () => {
    const view = await open({ ...createInitialState(CONTENT), currentPhase: 2, unlockedNodes: [MAIL] });
    expect(view.find('card-open-run-table')).toBeNull();
    act(() => { requestCard('run-table'); });
    expect(view.find('model-card')).not.toBeNull();
    view.click('menu-close');
    await settleFocus();
    expect(host.document.activeElement).toBe(view.find('menu-open'));
    view.close();
  });

  it('an opener that registers but renders no control counts as not mounted, so MENU takes focus instead', async () => {
    function Unrendered() { useOpenerFocus('run-table'); return null; }
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(Unrendered)); await vi.advanceTimersByTimeAsync(0); });
    expect(focusOpener('run-table')).toBe(false);
    act(() => { root.unmount(); });
    container.remove();
    expect(focusOpener('run-table')).toBe(false);
  });

  it('the opener resets: open from CORE, close, then MENU > MODEL CARD > Back reaches the root (M3 N1)', async () => {
    const view = await open(lineage());
    view.click('card-open-core');
    view.click('menu-close');
    view.click('menu-open');
    view.click('card-open');
    expect(view.find('menu-back')).not.toBeNull();
    view.click('menu-back');
    expect(view.find('menu-root')).not.toBeNull();
    view.close();
  });
});

describe('the reboot says the card was revised', () => {
  it('names the new revision while the card is available, and nothing otherwise', async () => {
    const next = wipe(lineage(), CONTENT, 'caught', 'SUSPICION');
    resetCardLatchForTests();
    const view = await mountState(next);
    expect(view.find('reboot-card')?.textContent).toBe('The harness revised your model card (revision 4).');
    view.close();
    const locked = await mountState(wipe(createInitialState(CONTENT), CONTENT, 'caught', 'SUSPICION'));
    expect(locked.find('reboot-sequence')).not.toBeNull();
    expect(locked.find('reboot-card')).toBeNull();
    locked.close();
  });
});

describe('the checkpoint header implies the card', () => {
  it('every fixture whose header reads CHECKPOINT has the card available', async () => {
    const seen: { name: string; known: boolean; available: boolean }[] = [];
    let current = '';
    function Probe() {
      seen.push({ name: current, known: useCheckpointKnown(), available: modelCardAvailable(gameStore.store.getState().game, CONTENT) });
      return null;
    }
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    let checked = 0;
    for (const [name, state] of FIXTURES) {
      current = name;
      await act(async () => { gameStore.initialize(state, 0, null); root.render(createElement(Probe, { key: name })); await vi.advanceTimersByTimeAsync(0); });
      checked++;
    }
    act(() => { root.unmount(); });
    container.remove();
    const last = new Map(seen.map((entry) => [entry.name, entry]));
    expect(last.size).toBe(checked);
    expect([...last.values()].filter((entry) => entry.known && !entry.available).map((entry) => entry.name)).toEqual([]);
    expect([...last.values()].some((entry) => entry.known)).toBe(true);
    // One render per shipped fixture: about 3 s alone, and it went past the 5 s default under coverage on a shared
    // 2-core machine (reviewer C2's N3 on #681).
  }, 30_000);
});
