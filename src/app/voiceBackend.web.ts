/** The optional playback bundle is fetched only after a valid web playback request. */
import type { VoiceBackend } from './voiceBackend';

let loaded: VoiceBackend | undefined;

export function voiceBackend(): VoiceBackend | Promise<VoiceBackend> {
  return loaded ?? import('./audioPlayer').then((backend) => { loaded = backend; return backend; });
}
