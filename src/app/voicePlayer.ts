/**
 * Playback for the committed transmission clips: one clip at a time, whoever asks. READ asks on
 * a press; since #462 the autoplay policy (`voiceAutoplay.ts`) also asks, once per line, the
 * first time the feed shows it. That policy owns the two hazards an autoplay carries (a gesture
 * rule that can swallow a clip, and two lines talking at once): it waits for a gesture and for
 * silence before it asks. This module stays the one place a clip is started or stopped.
 *
 * It shares the app's single audio session with the soundtrack (`ensureAudioMode`) rather than
 * assuming the soundtrack configured it: music is optional, and a player who muted it must still
 * get working transmissions.
 *
 * It also reports when a clip is talking (`onVoiceActivity`) so the soundtrack can duck under
 * it. The signal points outward only: this module does not import the music controller, and
 * the two are joined in `musicSession.ts`.
 */
import { createStore } from 'zustand/vanilla';
import { voiceBackend, type VoiceBackend } from './voiceBackend';
import { heldBy } from './pauseSignal';
import { OUTPUT_SCALE } from './outputLevel';
import voiceClipIds from './voiceClipIds.json';
import type { PendingAutoplay } from './voiceAutoplay';

interface LiveClip {
  id: string;
  volume: number;
  pending?: PendingAutoplay;
  player?: { volume: number };
  remove?(): void;
}

let playing: LiveClip | null = null;
let listener: ((talking: boolean) => void) | null = null;
let announced = false;
let failed: string | null = null;

/**
 * Which line's clip is in flight, for whoever needs to show it (READ becomes STOP while its own
 * line talks) or wait for it (the autoplay queue starts the next line only into silence). Kept
 * apart from `onVoiceActivity`, whose one listener is the soundtrack's duck.
 */
export const voiceSpeaking = createStore<{ id: string | null; loading: boolean; failed: string | null }>(
  () => ({ id: null, loading: false, failed: null }),
);

/** Report edges only, so a listener never hears the same state twice. */
function announce(): void {
  const id = playing?.id ?? null;
  const loading = playing !== null && playing.player === undefined;
  const state = voiceSpeaking.getState();
  if (state.id !== id || state.loading !== loading || state.failed !== failed) voiceSpeaking.setState({ id, loading, failed });
  const talking = playing?.player !== undefined;
  if (talking === announced) return;
  announced = talking;
  listener?.(talking);
}

/** State first, so a player that throws while being removed still leaves nothing "playing". */
function release(): void {
  const clip = playing;
  playing = null;
  clip?.remove?.();
}

/** Release, and report the ending even if the player throws while being removed: a clip that
 *  is gone must never leave the soundtrack believing it is still talking. */
function end(): void {
  try { release(); } finally { announce(); }
}

/**
 * Hear when a clip starts talking and when the last one stops. One listener, because there is
 * one soundtrack; a second subscription replaces the first. A late subscriber is told at once
 * if a clip is already in flight. Returns the unsubscribe.
 */
export function onVoiceActivity(next: (talking: boolean) => void): () => void {
  listener = next;
  if (announced) next(true);
  return () => { if (listener === next) listener = null; };
}

/** The same output scale as the score, so the two together keep their headroom (`outputLevel.ts`). */
function level(volume: number): number {
  return Math.max(0, Math.min(100, volume)) / 100 * OUTPUT_SCALE;
}

/** True when a clip was generated for this content id. Data-driven: no id is hard-coded here. */
export function hasVoiceClip(id: string): boolean {
  return voiceClipIds.includes(id);
}

/**
 * Stop the clip in flight, if any. With an id, stop it only when it is that line's clip: two
 * widgets share this one player, and a widget whose own line changed must not silence a clip
 * the other one started.
 */
export function stopVoiceClip(id?: string): void {
  if (playing === null || (id !== undefined && playing.id !== id)) return;
  end();
}

/** Follow the preference while a clip is talking, not only at the moment it starts. */
export function setVoiceVolume(volume: number): void {
  if (playing === null) return;
  playing.volume = level(volume);
  if (playing.player) playing.player.volume = playing.volume;
}

/**
 * Play one clip and release it. Starting a clip stops whatever was playing, so a rapid second
 * press cannot leave two voices overlapping; a finished clip releases its own player.
 *
 * A failed clip is released the same way. expo-audio reports a media failure as a status whose
 * `error` is set (web: the element's `error` event and a rejected `play()`; Android:
 * `onPlayerError`; iOS: the item's `.failed` status) and never follows it with `didJustFinish`,
 * so waiting for the ending alone left the soundtrack ducked under silence. The soundtrack
 * reads the same field for its own failures (`createMusicPlayer`).
 *
 * `started` runs once, on the first status that reports the clip playing: the moment it was
 * heard, as distinct from the moment it was asked for. A clip the browser refuses never runs it.
 */
export function playVoiceClip(id: string, volume: number, started?: () => void, pending?: PendingAutoplay): void {
  if (!hasVoiceClip(id)) return;
  const clip: LiveClip = { id, volume: level(volume), ...(pending === undefined ? {} : { pending }) };
  try {
    // Replacing a clip is one uninterrupted span for ducking.
    release();
    playing = clip;
    failed = null;
    const backend = voiceBackend();
    if ('then' in backend) {
      // Own the slot synchronously so no queued voice can claim it during the import.
      void backend.then((loaded) => {
        if (playing !== clip) return;
        if (pending && !pending.allowed()) { cancelPendingVoice(true); return; }
        startClip(loaded, clip, started);
        announce();
      }).catch(() => { failClip(clip); });
    } else {
      startClip(backend, clip, started);
    }
  } catch (error) {
    try { release(); } catch { /* the original failure is the one worth reporting */ }
    throw error;
  } finally {
    announce();
  }
}

/** A failed fetch or start releases the reservation and leaves READ available again. */
function failClip(clip: LiveClip): void {
  if (playing !== clip) return;
  failed = clip.id;
  end();
}

/** This stays synchronous when the backend is already loaded, including native calls. */
function startClip(backend: VoiceBackend, clip: LiveClip, started?: () => void): void {
  void backend.ensureAudioMode().catch(() => undefined);
  const player = backend.createVoiceAudioPlayer(clip.id);
  let subscription: { remove(): void } | null = null;
  clip.player = player;
  clip.remove = () => { subscription?.remove(); backend.releasePlayer(player); };
  let heard = false;
  player.volume = clip.volume;
  subscription = player.addListener('playbackStatusUpdate', (status) => {
    if (playing !== clip) return;
    if (status.playing && !heard) { heard = true; started?.(); }
    if (status.error) failClip(clip);
    else if (status.didJustFinish || (heard && heldBy(status))) end();
  });
  player.play();
}

/** Reject pending work when the app leaves the session that asked for it. */
export function cancelPendingVoice(deferAutoplay = false): void {
  if (playing === null || playing.player !== undefined) return;
  if (deferAutoplay) playing.pending?.defer();
  end();
}
