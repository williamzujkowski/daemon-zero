/**
 * One line of the model card, with its column in words at the start (spec revision 3 §2): ON FILE is the lab's record,
 * KNOWN TO YOU is what the instance knows and the record does not say, REFERENCE is outside the fiction.
 */
import { Text } from '../PhaseTheme';
import { theme } from '../theme';

export type CardColumn = 'ON FILE' | 'KNOWN TO YOU' | 'REFERENCE';

export function Line({ column, testID, muted = false, children }: { column: CardColumn; testID: string; muted?: boolean; children: string }) {
  return <Text testID={'card-line-' + testID} style={muted ? theme.muted : theme.text}>
    <Text style={theme.muted}>{column + ' // '}</Text>{children}
  </Text>;
}
