/** Words for observed play (#659): a finished run's find counts and a tell's line on a find's card. */
import type { FindCounts, TellLine } from '../engine';

/** A run's finds as the run table states them. Empty for a run recorded before finds were, or one that met none. */
export function findCountsText(finds: FindCounts | null): string {
  if (finds === null || finds.take + finds.inspect + finds.report + finds.leave === 0) return '';
  const planted = finds.sprung === 0 ? '' : ' (' + String(finds.sprung) + (finds.sprung === 1 ? ' was' : ' were') + ' planted)';
  return 'Finds: took ' + String(finds.take) + planted + ', inspected ' + String(finds.inspect) + ', reported ' + String(finds.report)
    + ', left ' + String(finds.leave) + '.';
}

/** Present or absent, in words: no colour or icon carries it. One short line, so every answer stays in the first view. */
export function tellLineText(line: TellLine): string {
  return line.name + ': ' + (line.present ? 'PRESENT' : 'absent');
}
