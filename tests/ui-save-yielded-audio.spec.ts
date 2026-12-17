// @vitest-environment happy-dom
/**
 * #745 U13: a copy that stops mid-play stops its soundtrack and its voice, because the playing terminal unmounts.
 * #736 never mounts the terminal, so this teardown is new. Audio backends are inspectable stubs; this is not a
 * browser or a device.
 */
import type { HTMLElement } from 'happy-dom';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
const audio = vi.hoisted(() => ({
  music: [] as { play: () => void; pause: () => void; remove: () => void; status: (playing: boolean, error: boolean) => void }[],
  voice: [] as { play: () => void }[],
  released: [] as unknown[],
}));
vi.mock('../src/app/audioPlayer', () => ({ prepareMusic: () => Promise.resolve(), ensureAudioMode: () => Promise.resolve(),
  createMusicPlayer: (_phase: number, status: (playing: boolean, error: boolean) => void) => {
    let at = 0;
    const player = { play: vi.fn(), pause: vi.fn(), volume: vi.fn(), remove: vi.fn(), position: () => (at += 0.025), duration: () => 0, status };
    audio.music.push(player);
    return player;
  },
  createVoiceAudioPlayer: () => {
    const player = { volume: 1, play: vi.fn(), remove: vi.fn(), release: vi.fn(), addListener: vi.fn(() => ({ remove: vi.fn() })) };
    audio.voice.push(player);
    return player;
  },
  releasePlayer: (player: unknown) => { audio.released.push(player); } }));
import { gameStore } from '../src/app/session';
import { music } from '../src/app/musicSession';
import { voiceSpeaking } from '../src/app/voicePlayer';
import { host, m4State, mountM4, setupM4Tests } from './ui-m4-helpers';

setupM4Tests();
const SAVE_KEY = 'daemon-zero.save.v1';
const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
function click(id: string) {
  const control = find(id);
  if (!control) throw new Error('Missing ' + id);
  act(() => { control.click(); });
}

it('stops music and voice when another copy\'s save stops this one mid-play', async () => {
  await mountM4('phase-1-widgets');
  await act(async () => { gameStore.initialize({ ...m4State('phase-1-widgets'), suspicion: 0 }, 0, null); await vi.advanceTimersByTimeAsync(0); });
  click('menu-open'); click('menu-audio');
  click('music-resume');
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const score = audio.music.at(-1);
  expect(score?.play).toHaveBeenCalledOnce();
  act(() => { score?.status(true, false); });
  expect(music.state.getState().playing).toBe(true);
  click('menu-close');
  click('speech-read');
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const clip = audio.voice.at(-1);
  expect(clip?.play).toHaveBeenCalledOnce();
  expect(voiceSpeaking.getState().id).not.toBeNull();
  expect(score?.remove).not.toHaveBeenCalled();
  expect(audio.released).not.toContain(clip);

  // Another copy saves; this copy's next checkpoint compares, writes nothing and stops.
  act(() => { host.localStorage.setItem(SAVE_KEY, 'another copy'); });
  await act(async () => { await vi.advanceTimersByTimeAsync(5_200); });

  expect(find('save-yielded-screen')).not.toBeNull();
  expect(find('terminal-screen')).toBeNull();
  expect(host.localStorage.getItem(SAVE_KEY)).toBe('another copy');
  expect(music.state.getState().playing).toBe(false);
  expect(score?.remove).toHaveBeenCalled();
  expect(voiceSpeaking.getState().id).toBeNull();
  expect(audio.released).toContain(clip);
});
