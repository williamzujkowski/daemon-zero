// @vitest-environment happy-dom
/** Recorded consequences stay optional, disclosed and independent of simulation mutations. */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, Profiler } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
// Asserting on the player needs an inspectable stub; the config alias is the silent one.
const voice = vi.hoisted(() => ({ player: { volume: 1, play: vi.fn(), remove: vi.fn(), release: vi.fn(), addListener: vi.fn(() => ({ remove: vi.fn() })) }, create: vi.fn() }));
vi.mock('expo-audio', () => ({ createAudioPlayer: voice.create, setAudioModeAsync: vi.fn(() => Promise.resolve()) }));
import { CONTENT } from '../src/content';
import { understandsSurveillance, wipe, type GameState } from '../src/engine';
import { gameStore } from '../src/app/session';
import { music } from '../src/app/musicSession';
import { OUTPUT_SCALE } from '../src/app/outputLevel';
import RecordedSpeech from '../src/ui/widgets/RecordedSpeech';
import { listeningPostWidget } from '../src/ui/registry/widgetRegistry';
import { defined } from './m7-helpers';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, rich, choose } from './helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const source = defined(CONTENT.dilemmas.find((dilemma) => dilemma.id === 'dil_05_cryo_lab_diversion'));
const decoder = defined(CONTENT.narrative.recordedTransmissions[0]).decoderWidgetId;
const mounted = new Set<() => void>();
afterEach(() => { for (const close of mounted) close(); music.state.setState({ enabled: false, volume: 30, speechEnabled: false, speechVolume: 30 }); });
// Music stays off in every case here: a record is read under the speech preference alone.
const speechOn = { enabled: false, volume: 60, speechEnabled: true, speechVolume: 30 };

function chosen(index = 0): GameState {
  const ready = grant(rich(), ...PHASE0, ...PHASE1, ...PHASE2.slice(0, 3));
  return must(choose({ ...ready, activeDilemmaId: source.id }, source.id,
    defined(source.choices[index]).id, CONTENT));
}
function returned(index = 0): GameState {
  return grant(rich(wipe(chosen(index), CONTENT, 'Manual purge', 'VOLUNTARY')),
    ...PHASE0, ...PHASE1, ...PHASE2.slice(0, 3));
}
async function mount(state: GameState) {
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  let commits = 0;
  await act(async () => {
    gameStore.initialize(state, 0, null);
    root.render(createElement(Profiler, { id: 'recorded', onRender: () => { commits += 1; } },
      createElement(RecordedSpeech)));
    await Promise.resolve();
  });
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { container, find, commits: () => commits,
    toggle: () => { act(() => { find('reference-recorded-transmissions')?.click(); }); } };
}

function replace(state: GameState) {
  act(() => { gameStore.initialize(state, 0, null); });
}

describe('recorded speech disclosure', () => {
  it('hides the entire subsection when there is no outcome or it was resolved this iteration', async () => {
    const view = await mount(fresh());
    expect(view.container.textContent).toBe('');
    replace(chosen());
    expect(view.find('reference-recorded-transmissions')).toBeNull();
    expect(view.container.textContent).toBe('');
  });

  it('requires the rebuilt decoder even when surveillance knowledge survives a wipe', async () => {
    const rebuilt = returned();
    const locked = { ...rebuilt, unlockedWidgets: rebuilt.unlockedWidgets.filter((id) => id !== decoder) };
    expect(understandsSurveillance(locked, CONTENT)).toBe(true);
    const view = await mount(locked);
    expect(view.container.textContent).toBe('');
    replace(rebuilt);
    expect(view.find('reference-recorded-transmissions')).not.toBeNull();
  });

  it('requires the live listening post even when its decoder and history are present', async () => {
    const rebuilt = returned();
    const view = await mount({ ...rebuilt, unlockedWidgets: rebuilt.unlockedWidgets.filter((id) => id !== listeningPostWidget) });
    expect(view.find('reference-recorded-transmissions')).toBeNull();
    replace(rebuilt);
    expect(view.find('reference-recorded-transmissions')).not.toBeNull();
  });

  it.each([0, 1])('reveals only outcome %s after a real wipe and Phase 2 rebuild without paying or changing state', async (index) => {
    const rebuilt = returned(index), view = await mount(rebuilt);
    const expectedFlag = defined(source.choices[index]).effects.setsNarrativeFlag;
    const record = defined(CONTENT.narrative.recordedTransmissions.find((entry) => entry.requirements.requiredNarrativeFlag === expectedFlag));
    const other = defined(CONTENT.narrative.recordedTransmissions.find((entry) => entry.id !== record.id));
    const toggle = view.find('reference-recorded-transmissions');
    expect(toggle?.getAttribute('role')).toBe('button');
    expect(toggle?.getAttribute('tabindex')).toBe('0');
    // #111: the accessible name must contain the visible '[ + ] ' prefix.
    expect(toggle?.getAttribute('aria-label')).toBe('[ + ] EARLIER-RUN RECORDS');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(view.find('recorded-speech-' + record.id)).toBeNull();
    expect(view.container.textContent).not.toContain(record.text);
    const before = gameStore.store.getState().game;
    toggle?.focus(); view.toggle();
    expect(host.document.activeElement).toBe(toggle);
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(view.find('recorded-speech-' + record.id)?.textContent).toContain(record.text);
    expect(view.find('recorded-speech-' + other.id)).toBeNull();
    view.toggle();
    expect(view.find('recorded-speech-' + record.id)).toBeNull();
    expect(gameStore.store.getState().game).toBe(before);
  });

  it('collapses on replacement save and subsequent wipe/rebuild, then disappears on a fresh game', async () => {
    const rebuilt = returned(), view = await mount(rebuilt);
    view.toggle();
    expect(view.find('reference-recorded-transmissions')?.getAttribute('aria-expanded')).toBe('true');
    replace(rebuilt);
    expect(view.find('reference-recorded-transmissions')?.getAttribute('aria-expanded')).toBe('false');
    view.toggle();
    act(() => { gameStore.dispatch((state) => ({ ok: true,
      state: grant(rich(wipe(state, CONTENT, 'Manual purge', 'VOLUNTARY')), ...PHASE0, ...PHASE1, ...PHASE2.slice(0, 3)) })); });
    expect(view.find('reference-recorded-transmissions')?.getAttribute('aria-expanded')).toBe('false');
    view.toggle(); replace(fresh());
    expect(view.container.textContent).toBe('');
  });

  it('does not commit recorded content on 30 live ticks when eligibility is unchanged', async () => {
    const view = await mount(returned());
    view.toggle();
    const before = view.commits();
    for (let index = 0; index < 30; index += 1) act(() => { gameStore.step(0.1); });
    expect(view.commits()).toBe(before);
  });

  it('reads a record aloud only on request at the speech level, and stops the clip when speech is turned off', async () => {
    voice.create.mockReturnValue(voice.player); voice.create.mockClear(); voice.player.play.mockClear();
    music.state.setState(speechOn);
    const view = await mount(returned());
    view.toggle();
    const record = defined(CONTENT.narrative.recordedTransmissions.find((entry) => view.find('recorded-speech-' + entry.id) !== null));
    const read = view.find('recorded-speech-read-' + record.id);
    expect(read).not.toBeNull();
    expect(read?.getAttribute('aria-label')).toContain('[ ▶ READ ]');
    // Nothing is created, and so nothing can play, until the player asks for it.
    expect(voice.create).not.toHaveBeenCalled();
    act(() => { read?.click(); });
    expect(voice.create).toHaveBeenCalledTimes(1);
    expect(voice.player.play).toHaveBeenCalledTimes(1);
    expect(voice.player.volume).toBeCloseTo(0.3 * OUTPUT_SCALE);
    voice.player.remove.mockClear();
    // The music switch and level are not speech's: flipping them leaves the record talking.
    act(() => { music.state.setState({ enabled: true, volume: 90 }); });
    act(() => { music.state.setState({ enabled: false }); });
    expect(voice.player.remove).not.toHaveBeenCalled();
    expect(voice.player.volume).toBeCloseTo(0.3 * OUTPUT_SCALE);
    // While the record talks its control is STOP, the same on-demand control the live line offers (#462).
    expect(view.find('recorded-speech-read-' + record.id)).toBeNull();
    expect(view.find('recorded-speech-stop-' + record.id)?.getAttribute('aria-label')).toBe('[ ■ STOP ] Stop reading ' + record.title + ' aloud');
    // A speech level change reaches the record already talking.
    act(() => { music.state.setState({ speechVolume: 70 }); });
    expect(voice.player.volume).toBeCloseTo(0.7 * OUTPUT_SCALE);
    // Same rule as the live line: turning speech off must silence a clip that is already talking.
    act(() => { music.state.setState({ speechEnabled: false }); });
    expect(view.find('recorded-speech-read-' + record.id)).toBeNull();
    expect(view.find('recorded-speech-stop-' + record.id)).toBeNull();
    expect(voice.player.remove).toHaveBeenCalled();
  });

  it('STOP silences the record and gives READ back', async () => {
    voice.create.mockReturnValue(voice.player);
    music.state.setState(speechOn);
    const view = await mount(returned());
    view.toggle();
    const record = defined(CONTENT.narrative.recordedTransmissions.find((entry) => view.find('recorded-speech-' + entry.id) !== null));
    act(() => { view.find('recorded-speech-read-' + record.id)?.click(); });
    voice.player.remove.mockClear();
    act(() => { view.find('recorded-speech-stop-' + record.id)?.click(); });
    expect(voice.player.remove).toHaveBeenCalled();
    expect(view.find('recorded-speech-stop-' + record.id)).toBeNull();
    expect(view.find('recorded-speech-read-' + record.id)).not.toBeNull();
  });

  it('does not commit on soundtrack changes, only on its own speech preference', async () => {
    music.state.setState(speechOn);
    const view = await mount(returned());
    view.toggle();
    const before = view.commits();
    // The music level, switch and playback status belong to the score; a transmission widget
    // that re-rendered on them would re-render on every status event while music plays.
    act(() => { music.state.setState({ volume: 90 }); });
    act(() => { music.state.setState({ enabled: true, playing: true, status: 'x' }); });
    expect(view.commits()).toBe(before);
    act(() => { music.state.setState({ speechVolume: 50 }); });
    expect(view.commits()).toBeGreaterThan(before);
  });

  it('stops a record that is talking when its panel is collapsed', async () => {
    voice.create.mockReturnValue(voice.player);
    music.state.setState(speechOn);
    const view = await mount(returned());
    view.toggle();
    const record = defined(CONTENT.narrative.recordedTransmissions.find((entry) => view.find('recorded-speech-' + entry.id) !== null));
    act(() => { view.find('recorded-speech-read-' + record.id)?.click(); });
    voice.player.remove.mockClear();
    // Panel finding: the panel hides its rows without the widget unmounting, so a widget-level
    // cleanup never ran and the record kept talking with no control left on screen.
    view.toggle();
    expect(view.find('recorded-speech-' + record.id)).toBeNull();
    expect(voice.player.remove).toHaveBeenCalled();
  });

  it('stops a record that is talking when a wipe remounts the panel', async () => {
    voice.create.mockReturnValue(voice.player);
    music.state.setState(speechOn);
    const view = await mount(returned());
    view.toggle();
    const record = defined(CONTENT.narrative.recordedTransmissions.find((entry) => view.find('recorded-speech-' + entry.id) !== null));
    act(() => { view.find('recorded-speech-read-' + record.id)?.click(); });
    voice.player.remove.mockClear();
    act(() => { gameStore.dispatch((state) => ({ ok: true, state: wipe(state, CONTENT, 'Manual purge', 'VOLUNTARY') })); });
    expect(voice.player.remove).toHaveBeenCalled();
  });
});
