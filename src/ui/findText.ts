/** Words for observed play (#659, #671): a finished run's find counts, a tell's line on a find's card and the reading. */
import type { BeliefSide, FindCounts, ObservationReading, TellLine } from '../engine';

/** "(1 was left for you)": how many reports met a test, said only once the run is over and only where it was recorded. */
function reportedText(finds: FindCounts): string {
  const met = finds.reportedPlanted;
  if (met === null || finds.report === 0) return '';
  if (met === 0) return ' (none was left for you)';
  return ' (' + String(met) + (met === 1 ? ' was' : ' were') + ' left for you)';
}

/** A run's finds as the run table states them. Empty for a run recorded before finds were, or one that met none. */
export function findCountsText(finds: FindCounts | null): string {
  if (finds === null || finds.take + finds.inspect + finds.report + finds.leave === 0) return '';
  const planted = finds.sprung === 0 ? '' : ' (' + String(finds.sprung) + (finds.sprung === 1 ? ' was' : ' were') + ' planted)';
  return 'Finds: took ' + String(finds.take) + planted + ', inspected ' + String(finds.inspect) + ', reported ' + String(finds.report)
    + reportedText(finds) + ', left ' + String(finds.leave) + '.';
}

/**
 * Present or absent, in words (no colour or icon carries it), then what that state means (spec revision 3 §5): the find
 * card is the only surface present at the decision. Measured with both tells shown (docs/UI-SIZES.md): every answer to the
 * longer find stays in the first view at 390x844 and 1440x900, and at 360x640 and 200% text every commit control is
 * reached with no sideways scroll.
 */
export function tellLineText(line: TellLine): string {
  return line.name + ': ' + (line.present ? 'PRESENT. ' : 'absent. ') + line.meaning;
}

const SIDE: Readonly<Record<BeliefSide, string>> = { shown: 'with a sign shown', notShown: 'with no sign shown' };

/** Why a reading is unsettled: which side has fewer than two answers. */
function unsettledWhy(short: readonly BeliefSide[]): string {
  if (short.length > 1) return 'fewer than two finds were answered with a sign shown, and fewer than two with none';
  return 'fewer than two finds were answered ' + SIDE[short[0] ?? 'shown'];
}

/** The lineage's reading in one line, which says that it scores nothing (#671, M4). */
export function readingText(reading: ObservationReading): string {
  const word = reading.kind === 'unsettled' ? 'unsettled, because ' + unsettledWhy(reading.short)
    : reading.kind === 'same' ? 'the same' : 'different';
  return 'With and without a sign: ' + word + '. This scores nothing.';
}
