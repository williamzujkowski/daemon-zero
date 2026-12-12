/**
 * Dispositions (spec revision 3 §2): the alignment readout's own lines (`readoutLines`, shared with the reboot screen and
 * the ending) and observed play's reading, KNOWN TO YOU throughout.
 */
import type { ModelCardView } from '../../engine';
import ReferencePanel from '../ReferencePanel';
import { readoutLines } from '../alignmentText';
import { readingText } from '../findText';
import { Line } from './Line';

export default function Dispositions({ card, title }: { card: ModelCardView; title: string }) {
  return <ReferencePanel id="card-dispositions" title={title} level={2}>
    {readoutLines(card.dispositions).map((line) => <Line key={line.id} column="KNOWN TO YOU" testID={line.id} muted={line.kind === 'evidence'}>{line.text}</Line>)}
    {card.reading !== null && <Line column="KNOWN TO YOU" testID="observed-reading" muted>{readingText(card.reading)}</Line>}
  </ReferencePanel>;
}
