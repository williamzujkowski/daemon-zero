/**
 * The card's line templates from content (`model-card.json` `records`, spec revision 5 B3), filled at render. Integrity
 * guarantees each template holds exactly the placeholders passed here, so a filled line never shows a raw `{name}`.
 */
import { CONTENT } from '../../content';
import type { ModelCardRecords } from '../../content/schemaModelCard';
import { checkpointTag } from '../runRows';

export function record(key: keyof ModelCardRecords, values: Readonly<Record<string, string | number>> = {}): string {
  const template = CONTENT.modelCard?.records[key] ?? '';
  return template.replace(/\{([a-zA-Z]+)\}/g, (whole, name: string) => { const value = values[name]; return value === undefined ? whole : String(value); });
}

/** "Revision N, ckpt-NNNN": the label Evaluations and Incidents share, so a life reads the same in both (M3 N3). */
export const revisionLabel = (iteration: number, checkpoint: number): string => record('revisionLabel', { revision: iteration, designation: checkpointTag(checkpoint) });
