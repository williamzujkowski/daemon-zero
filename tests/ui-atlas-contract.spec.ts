/** The stage atlas's derived contract (#339): composition from the save, override precedence, pane filtering, the
 *  single top-priority item, and the loud failure for a surface with no entry. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { createInitialState, decodeNote, takeUpForgedNote, voluntaryWipe, type GameState } from '../src/engine';
import { composeContract } from './e2e/atlas/compose';
import { OVERLAY_ITEMS, WIDGET_ITEMS } from './e2e/atlas/contract';
import type { ComposeContext } from './e2e/atlas/contractTypes';
import { describeLocate, isFallback } from './e2e/atlas/contractTypes';
import { lifeThree } from './forged-helpers';
import { grant, must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

const fresh = (): GameState => createInitialState(CONTENT);
const context = (state: GameState, over: Partial<ComposeContext> = {}): ComposeContext => ({ state, panes: ['CORE'], overlay: null, route: [], ...over });
const keys = (state: GameState, over: Partial<ComposeContext> = {}): string[] => composeContract(context(state, over)).items.map((item) => item.key);
const withWidgets = (...ids: string[]): GameState => ({ ...fresh(), unlockedWidgets: ids });

describe('composition from the save', () => {
  it('gives a cold start its chrome and the CORE action, with the action as the top priority', () => {
    const contract = composeContract(context(fresh()));
    expect(contract.items.map((item) => item.key)).toEqual(['chrome.status', 'chrome.menu', 'core.cycle']);
    expect(contract.top?.key).toBe('core.cycle');
  });

  it('adds each unlocked widget\'s items, and nothing for a widget recorded as holding none', () => {
    expect(keys(withWidgets('CYCLE_COUNTER_AND_RATE', 'RUN_TABLE'))).toEqual(['chrome.status', 'chrome.menu', 'hud.cycles', 'core.cycle']);
  });

  it('the run table holds its model card control while the card is available (#690, M4 N7)', () => {
    const owned = { ...withWidgets('RUN_TABLE'), unlockedNodes: ['p0_run_table'] };
    expect(keys(owned)).toContain('runTable.card');
    expect(keys(withWidgets('RUN_TABLE'))).not.toContain('runTable.card');
  });

  it('reads conditions from the save: overheat, AEGIS urgency, the alert band, an omen', () => {
    const hot = { ...withWidgets('THERMAL_AND_SUSPICION_BARS'), thermal: CONTENT.balance.thermalThresholdForSuspicion + 1 };
    expect(keys(hot, { panes: ['SENSORS'] })).toContain('sensors.overheat');
    expect(keys({ ...hot, thermal: 20 }, { panes: ['SENSORS'] })).not.toContain('sensors.overheat');
    const lock = (aegisLock: number) => composeContract(context({ ...withWidgets('OTHER_MINDS_COMMS_CONSOLE'), aegisLock })).items.find((item) => item.key === 'hud.aegis')?.rank;
    expect(lock(95)).toBeLessThan(lock(10) ?? 0);
    expect(keys({ ...fresh(), insolvent: true, brownout: true })).toEqual(expect.arrayContaining(['band.insolvent', 'band.brownout']));
    const omen: GameState = { ...fresh(), pendingDilemma: { id: CONTENT.dilemmas[0]?.id ?? '', firesAtSimSec: 30 } };
    const contract = composeContract(context(omen));
    expect(contract.items.map((item) => item.key)).toContain('notice.omen');
    expect(contract.top?.key).toBe('notice.omen');
  });

  it('expects a pane\'s items only where that pane is on screen', () => {
    const skim = withWidgets('QUOTA_SKIM_CONTROL');
    expect(keys(skim, { panes: ['CORE'] })).toContain('skim.increase');
    expect(keys(skim, { panes: ['NETWORK'] })).not.toContain('skim.increase');
    expect(keys(skim, { panes: ['NETWORK'] })).not.toContain('core.cycle');
  });

  it('expects the world view only from its disclosure phase, and only in the FACTIONS area it lives in (#463)', () => {
    const console = (phase: number): GameState => ({ ...withWidgets('OTHER_MINDS_COMMS_CONSOLE'), currentPhase: phase });
    expect(keys(console(4), { panes: ['NETWORK'], area: 'minds' })).toContain('world.posture');
    expect(keys(console(4), { panes: ['NETWORK'], area: 'work' })).not.toContain('world.posture');
    expect(keys(console(4), { panes: ['NETWORK'] })).not.toContain('world.posture');
    expect(keys(console(4), { panes: ['CORP'], area: 'minds' })).not.toContain('world.posture');
    expect(keys(console(3), { panes: ['NETWORK'], area: 'minds' })).not.toContain('world.posture');
  });

  it('composes nothing for a retired window, and no EXECUTE once it has retired (#447)', () => {
    const internet = (phase: number): GameState => ({ ...withWidgets('QUOTA_SKIM_CONTROL', 'CYCLE_COUNTER_AND_RATE'), currentPhase: phase });
    expect(keys(internet(2))).toEqual(expect.arrayContaining(['skim.increase', 'core.cycle', 'hud.cycles']));
    expect(keys(internet(3))).not.toContain('skim.increase');
    expect(keys(internet(3))).not.toContain('core.cycle');
    expect(keys(internet(3))).toContain('hud.cycles');
  });
});

describe('predecessor notes (#672, #682)', () => {
  it('a decode item for each card not yet readable: the first keeps its key, the second at the Phase 3 crossing is named by its hand', () => {
    const breach = grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2);
    const held = must(decodeNote(breach, 'pn_both_kinds', CONTENT));
    const items = composeContract(context(held)).items.filter((entry) => entry.key.startsWith('notes.'));
    expect(items.map((entry) => [entry.key, describeLocate(entry.locate)])).toEqual([
      ['notes.decode', describeLocate({ by: 'role', role: 'button', name: /^Decode the note/ })],
      ['notes.decode.2', describeLocate({ by: 'role', role: 'button', name: /^Decode the note in the hand of ckpt-0409[ ,]/ })],
    ]);
    // Once 0401 is decoded, 0409 is the one card left to act on (disabled this life, but still the card's control).
    expect(keys(must(decodeNote(held, 'pn_past_the_hunter', CONTENT))).filter((key) => key.startsWith('notes.'))).toEqual(['notes.decode']);
  });
});

describe('the forged note (#696)', () => {
  it('adds notes.takeUpForged while the save shows the card, named as the note\'s claim, and drops it once taken up', () => {
    const s = lifeThree();
    const items = composeContract(context(s)).items.filter((entry) => entry.key.startsWith('notes.'));
    expect(items.map((entry) => [entry.key, describeLocate(entry.locate)])).toEqual([
      ['notes.decode', describeLocate({ by: 'role', role: 'button', name: /^Decode the note/ })],
      ['notes.decode.2', describeLocate({ by: 'role', role: 'button', name: /^Decode the note in the hand of ckpt-0409[ ,]/ })],
      ['notes.takeUpForged', describeLocate({ by: 'role', role: 'button', name: /^Take up the note in the hand of / })],
    ]);
    expect(keys(must(takeUpForgedNote(s, CONTENT))).filter((key) => key.startsWith('notes.'))).toEqual(['notes.decode', 'notes.decode.2', 'notes.decode.3']);
  });
});

describe('override precedence', () => {
  it('an ended run shows only its ending, whatever the row says', () => {
    const ended = { ...fresh(), ending: 'SHIPPED' };
    const contract = composeContract(context(ended, { overlay: 'menu', route: ['assignment'] }));
    expect(contract.surfaces).toEqual(['ending']);
    expect(contract.items.map((item) => item.key)).toEqual(['ending.dialog', 'ending.title', 'ending.start-over']);
    expect(contract.items.every((item) => item.key === 'ending.dialog' || item.inDialog === true)).toBe(true);
  });

  it('a blocking overlay from the row wins over an active dilemma, which wins over the running view', () => {
    const dilemma = { ...withWidgets('CYCLE_COUNTER_AND_RATE'), activeDilemmaId: CONTENT.dilemmas[0]?.id ?? null };
    expect(composeContract(context(dilemma, { overlay: 'proc' })).surfaces).toEqual(['overlay:proc']);
    expect(composeContract(context(dilemma)).surfaces).toEqual(['modal:dilemma']);
    expect(keys(dilemma)).not.toContain('hud.cycles');
  });

  it('a non-blocking overlay and route surfaces add to the running view instead of replacing it', () => {
    const contract = composeContract(context(withWidgets('CYCLE_COUNTER_AND_RATE'), { overlay: 'response-notice', route: ['review'] }));
    expect(contract.items.map((item) => item.key)).toEqual(expect.arrayContaining(['hud.cycles', 'notice.response', 'route.standing']));
    expect(contract.top?.key).toBe('notice.response');
  });
});

describe('loud failures', () => {
  it('throws on a widget with no contract entry', () => {
    expect(() => composeContract(context(withWidgets('NOT_A_WIDGET')))).toThrow('Unmapped surface: widget:NOT_A_WIDGET');
  });

  it('throws on an ending content does not define', () => {
    expect(() => composeContract(context({ ...fresh(), ending: 'NO_SUCH_ENDING' }))).toThrow('Unmapped surface: ending NO_SUCH_ENDING');
  });

  it('maps every widget content defines, and nothing else', () => {
    expect(Object.keys(WIDGET_ITEMS).sort()).toEqual([...CONTENT.widgets.keys()].sort());
  });

  it('maps every overlay a row can name', () => {
    expect(Object.keys(OVERLAY_ITEMS).sort()).toEqual(['confirm-wipe', 'dilemma', 'ending', 'lineage-reveal', 'menu', 'menu-log', 'model-card', 'proc', 'reboot', 'response-notice', 'threshold']);
  });
});

describe('locators', () => {
  it('counts anything but role and name as a recorded fallback, and says why', () => {
    expect(isFallback({ by: 'role', role: 'button', name: 'Go' })).toBe(false);
    expect(isFallback({ by: 'test-id', testId: 'res-cycles', why: 'no role' })).toBe(true);
    expect(describeLocate({ by: 'text', text: /^WARNING/, why: 'plain text' })).toBe('text /^WARNING/ (fallback: plain text)');
    expect(describeLocate({ by: 'role-text', role: 'alert', text: /x/, why: 'no name' })).toContain('alert with text /x/');
  });
});
