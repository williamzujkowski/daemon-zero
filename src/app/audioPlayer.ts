/** SDK-compatible local music playback. Recording and background playback remain disabled. */
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { sourceFor } from './musicSources';
import { voiceSources } from './voiceSources';
import { heldBy } from './pauseSignal';
import { trackFor, type MusicPhase } from './musicTracks';
import type { MusicPlayer, MusicStatus } from './musicController';

/**
 * One audio session for the whole app, prepared once and by whichever surface needs it first.
 * It used to be prepared only by the soundtrack, so a player who muted the music and pressed
 * READ never configured the session at all - which is the sort of thing that plays silence on a
 * device and looks fine in a browser.
 */
let audioMode: Promise<void> | null = null;

export function ensureAudioMode(): Promise<void> {
  audioMode ??= setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false,
    shouldPlayInBackground: false, playsInSilentMode: false, interruptionMode: 'mixWithOthers',
    shouldRouteThroughEarpiece: false }).catch((error: unknown) => { audioMode = null; throw error; });
  return audioMode;
}

/**
 * Tests only: forget the prepared session so the next caller prepares it again. The app never
 * calls this; one preparation per process is the runtime contract. A spec that asserts a surface
 * prepares the session needs it, or the outcome depends on which test ran first (#857).
 */
export function resetAudioModeForTests(): void { audioMode = null; }

export function prepareMusic(): Promise<void> { return ensureAudioMode(); }

/**
 * Give a player back for good. `remove()` alone is not enough: on Android it only forgets the
 * player in the module's map, and the ExoPlayer, its AudioTrack and the media session
 * expo-audio builds for every player live on until the JavaScript object is garbage collected
 * (#186). `release()` is the shared-object call that detaches the native half at once; it is
 * what expo-audio's own `useAudioPlayer` hook runs on unmount. On the web it is `remove()`
 * again, which is harmless. Nothing may touch the player afterwards.
 */
export function releasePlayer(player: { remove(): void; release(): void }): void {
  try { player.remove(); } finally { player.release(); }
}

export function createMusicPlayer(phase: MusicPhase, changed: MusicStatus): MusicPlayer {
  const track = trackFor(phase);
  if (track === null) throw new Error('No score for phase ' + String(phase));
  // Metro packages each literal import in musicSources under the export's asset base path.
  const player = createAudioPlayer(sourceFor(track), { updateInterval: 500, allowsExternalPlayback: false });
  player.loop = true;
  const subscription = player.addListener('playbackStatusUpdate', (status) => {
    changed(status.playing && !status.isBuffering, Boolean(status.error), heldBy(status));
  });
  return { recreateAfterError: Platform.OS === 'web', play: () => { player.play(); }, pause: () => { player.pause(); },
    volume: (value) => { player.volume = value; },
    position: () => player.currentTime, duration: () => player.duration,
    remove: () => { subscription.remove(); releasePlayer(player); } };
}

/** Select a committed local voice asset only after playback is requested. */
export function createVoiceAudioPlayer(id: string) {
  const source = Object.hasOwn(voiceSources, id) ? voiceSources[id] : undefined;
  if (source === undefined) throw new Error('No recorded voice clip');
  return createAudioPlayer(source, { updateInterval: 250, allowsExternalPlayback: false });
}
