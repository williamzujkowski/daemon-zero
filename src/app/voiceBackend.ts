/** Native voice construction stays in the caller's input stack. */
import * as backend from './audioPlayer';

export type VoiceBackend = Pick<typeof backend, 'createVoiceAudioPlayer' | 'ensureAudioMode' | 'releasePlayer'>;

export function voiceBackend(): VoiceBackend | Promise<VoiceBackend> { return backend; }
