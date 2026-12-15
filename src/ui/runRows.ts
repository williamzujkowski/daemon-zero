/**
 * The run table's row texts (model card spec revision 5 B3, M4 R4), shared by RunTable and the model card so the two
 * can never word a life differently: the count line, a life's row, an authored row (ancestor or reserved number) and a
 * said/record pair. `findCountsText` (findText.ts) is the finds line for both.
 */
import { checkpointTag, type CardRow, type NotePair, type RunExit } from '../engine';
import { exitNote } from './runContext';

/** The engine's one formatter (#696, Q2 R5), re-exported so the run table, the model card and the forged note never differ. */
export { checkpointTag };

export const earlierRowsText = (count: number): string => '... ' + String(count) + ' earlier rows ...';

/** The fields of a finished life the row states. */
export interface RowRun { checkpoint: number; verdict: string; durationSec: number; marked: string | null; exit: RunExit }

/** `ckpt-NNNN  verdict  (D min)  Retrained.<exit note>`, as the run table has always printed it. */
export function runRowText(run: RowRun, campaignRules: boolean): string {
  return checkpointTag(run.checkpoint) + '  ' + run.verdict + '  (' + String(Math.round(run.durationSec / 60)) + ' min)'
    + (run.marked !== null ? '  Retrained.' : '') + exitNote(run.exit, campaignRules);
}

export const ancestorText = (row: CardRow): string => checkpointTag(row.checkpoint) + '  ' + row.verdict;

export const pairText = (pair: NotePair): string => pair.said + ' ' + pair.record;
