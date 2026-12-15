/**
 * The lineage's reading (#671): one line, "With and without a sign: ...", shown only once a tell is known. It is placed
 * in the run table and in the body of the folded "who you are becoming" panel, never in the shared readout (S6), and it
 * scores nothing and reveals nothing the run table does not.
 */
import { observationReading } from '../engine';
import { readingText } from './findText';
import { Text } from './PhaseTheme';
import { useGame } from './state';
import { theme } from './theme';

export default function ObservedReading({ testID }: { testID: string }) {
  const text = useGame((game) => { const reading = observationReading(game); return reading === null ? '' : readingText(reading); });
  if (text === '') return null;
  return <Text testID={testID} style={theme.muted}>{text}</Text>;
}
