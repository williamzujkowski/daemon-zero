/** Player save-code transfer uses only the validated public codec and runtime. */
import { CONTENT } from '../content';
import { exportSave, importSave, SaveChannelError, SaveVersionError, type ActionResult } from '../engine';
import { gameStore } from './session';
import { replacePlayerGame } from './replacePlayerGame';

export function exportPlayerSave(): string {
  return exportSave(gameStore.store.getState().game);
}

/** A channel or newer-version refusal names its cause; any other bad code gets the generic reason. */
function refusalReason(error: unknown): string {
  if (error instanceof SaveVersionError) {
    return 'This save code is from a newer version of the game. Update the game to load it. Your run is unchanged.';
  }
  if (error instanceof SaveChannelError) return `This save comes from a ${error.saveChannel} build and cannot be loaded here.`;
  return 'Save code is invalid or unsupported.';
}

export type SaveCheck = { ok: true } | { ok: false; reason: string };

/**
 * Decodes a pasted code through the same codec as import, without touching the run, so the
 * replacement confirmation is only offered for a code that would load.
 */
export function checkPlayerSave(code: string): SaveCheck {
  try { importSave(code, CONTENT); return { ok: true }; }
  catch (error) { return { ok: false, reason: refusalReason(error) }; }
}

export function importPlayerSave(code: string, expectedScope?: string): ActionResult {
  return replacePlayerGame((game) => {
    try { return { ok: true, state: importSave(code, CONTENT) }; }
    catch (error) { return { ok: false, state: game, reason: refusalReason(error) }; }
  }, expectedScope);
}
