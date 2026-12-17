/**
 * Encodes app timestamps around engine saves and treats both layers as untrusted.
 * Invalid saves are backed up before replacement; a save from a newer build is held untouched (#736);
 * writes go through the slot's compare-and-set, so a running copy never writes over a save it did not write (#745).
 */
import { z } from 'zod';
import { CONTENT } from '../content';
import type { ContentRegistry } from '../content/registry';
import { createInitialState, deserialize, SaveChannelError, SaveError, SaveVersionError, serialize, type GameState } from '../engine';
import { createSaveSlot } from './saveSlot';

export { SaveYieldedError } from './saveSlot';

export const SAVE_KEY = 'daemon-zero.save.v1';
export const BACKUP_KEY = 'daemon-zero.save.corrupt-backup';
const MAX_ENVELOPE_CHARS = 2_100_000;
/** The newest envelope this build writes; a later one came from a newer build. */
const ENVELOPE_VERSION = 2;
const SAVED_AT = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const GAME = z.string().max(1_000_000);
// Version 2 adds the persisted pause (vote-1795214789307-78d7g5s, #347): it qualifies savedAtMs, saying whether the
// gap since that moment counts as elapsed time. A version 1 envelope reads as not paused.
const SnapshotSchema = z.union([
  z.strictObject({ version: z.literal(2), savedAtMs: SAVED_AT, paused: z.boolean(), game: GAME }),
  z.strictObject({ version: z.literal(1), savedAtMs: SAVED_AT, game: GAME }).transform((v1) => ({ ...v1, version: 2 as const, paused: false })),
]);

export interface KeyValueStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, text: string): void | Promise<void>;
}

export interface LoadedSave {
  game: GameState;
  savedAtMs: number | null;
  /** The player paused before this save: no wall-clock catch-up on load. */
  paused: boolean;
  notice: string | null;
}

/**
 * Which version a newer save claims (#747): the envelope's own `version` when the envelope itself is newer, otherwise
 * the game's `schemaVersion`. The two count separately, so a number alone does not say which it is.
 */
export type SaveVersionKind = 'envelope' | 'game';

export interface HeldVersion {
  saveVersion: number;
  versionKind: SaveVersionKind;
}

/**
 * A save from a newer build: nothing was written, and `raw` is kept only so the escape can check the slot is
 * unchanged before replacing it. `raw` never goes into a log, an error or the store.
 */
export interface NewerSave extends HeldVersion {
  kind: 'newer';
  raw: string;
}

/** The envelope, not the game inside it, is newer: its own version is the one reported. */
class NewerEnvelopeError extends SaveVersionError {}

/** An envelope version above this build's: read before the strict schema, which would call it damaged. */
function newerEnvelope(parsed: unknown): number | null {
  if (typeof parsed !== 'object' || parsed === null || !('version' in parsed)) return null;
  const { version } = parsed;
  return typeof version === 'number' && Number.isSafeInteger(version) && version > ENVELOPE_VERSION ? version : null;
}

function decode(text: string, content: ContentRegistry): LoadedSave {
  if (text.length > MAX_ENVELOPE_CHARS) throw new SaveError('Save envelope is too large.');
  let raw: unknown;
  try { raw = JSON.parse(text); }
  catch { throw new SaveError('Save envelope is not valid JSON.'); }
  const newer = newerEnvelope(raw);
  if (newer !== null) throw new NewerEnvelopeError(newer, ENVELOPE_VERSION);
  const snapshot = SnapshotSchema.safeParse(raw);
  if (!snapshot.success) throw new SaveError('Save envelope failed validation.');
  const game = deserialize(snapshot.data.game, content);
  // App snapshots carry only a small live remainder; reject untrusted queued time before catch-up.
  if (game.tickAccumulatorSec > content.balance.liveCatchUpThresholdSec) {
    throw new SaveError('Save contains excessive pending live time.');
  }
  return {
    game,
    savedAtMs: snapshot.data.savedAtMs,
    paused: snapshot.data.paused,
    notice: null,
  };
}

/** A save from another channel is intact, so the player is told where it came from, not that it broke. */
function refusalNotice(error: SaveError): string {
  if (error instanceof SaveChannelError) {
    return `The save here comes from a ${error.saveChannel} build and cannot be loaded by this one. A backup was kept and a new run started.`;
  }
  return 'The save was damaged. A backup was kept and a new run started.';
}

export function createPersistence(adapter: KeyValueStorage, content: ContentRegistry = CONTENT) {
  const slot = createSaveSlot(adapter, SAVE_KEY);
  return {
    async load(): Promise<LoadedSave | NewerSave> {
      const raw = await adapter.getItem(SAVE_KEY);
      // Every path compares later writes against the text read here: the damaged one writes only the backup key.
      slot.loaded(raw);
      if (raw === null) return { game: createInitialState(content), savedAtMs: null, paused: false, notice: null };
      try { return decode(raw, content); }
      catch (error) {
        if (!(error instanceof SaveError)) throw error;
        // Held, not backed up and not replaced: only the confirmed escape may write over it (#736).
        if (error instanceof SaveVersionError) {
          return { kind: 'newer', raw, saveVersion: error.saveVersion, versionKind: error instanceof NewerEnvelopeError ? 'envelope' : 'game' };
        }
        // A failed backup must stop loading, rather than overwrite the only recoverable copy.
        await adapter.setItem(BACKUP_KEY, raw);
        return { game: createInitialState(content), savedAtMs: null, paused: false, notice: refusalNotice(error) };
      }
    },
    /** The slot as it is now, for the escape's check that nothing else wrote to it. */
    async peek(): Promise<string | null> {
      return adapter.getItem(SAVE_KEY);
    },
    save(game: GameState, savedAtMs: number, paused = false): Promise<void> {
      return slot.write(JSON.stringify({ version: 2, savedAtMs, paused, game: serialize(game) }));
    },
    /** Re-reads the slot after another copy may have written it; stops this copy if it did. */
    recheck: slot.recheck,
    yielded: slot.yielded,
    onYield: slot.onYield,
  };
}

export type Persistence = ReturnType<typeof createPersistence>;
