/**
 * What the wipe confirmation says of decoded notes (#677): the held notes a wipe now keeps or loses, counted, from the
 * engine's previewWipe and the notes manifest's lines. Nothing when this life holds no note.
 */
import { CONTENT } from '../content';
import type { WipePreview } from '../engine';

export function notesConfirmText(notes: WipePreview['notes']): string | null {
  const manifest = CONTENT.lineage.predecessorNotes;
  if (manifest === undefined) return null;
  const [ids, lines] = notes.kept.length > 0 ? [notes.kept, manifest.confirmKept] : [notes.lost, manifest.confirmLost];
  if (ids.length === 0) return null;
  return (ids.length === 1 ? lines.one : lines.many).replace('{count}', String(ids.length)) + '.';
}
