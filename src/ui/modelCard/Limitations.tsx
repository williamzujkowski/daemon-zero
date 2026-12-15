/**
 * Limitations (spec revision 5 B1): ON FILE, each mark retraining applied, from the finished life's record; KNOWN TO YOU,
 * whether each is still carried, was changed back, or was applied before the oldest life on the card, then the response
 * rung above nominal in MENU's own words. Undo stays on CORE's Conditioning. Formats only from its prop and static copy.
 */
import type { ModelCardView } from '../../engine';
import ReferencePanel from '../ReferencePanel';
import { responseText } from '../alertText';
import { Line } from './Line';
import { record } from './records';

export default function Limitations({ card, title }: { card: ModelCardView; title: string }) {
  const { onFile, known } = card.limitations;
  if (onFile.length + known.marks.length === 0 && known.alertLevel === null) return null;
  return <ReferencePanel id="card-limitations" title={title} level={2}>
    {onFile.map((entry) => <Line key={entry.iteration} column="ON FILE" testID={'lim-applied-' + String(entry.iteration)}>
      {record('applied', { mark: entry.name, revision: entry.iteration + 1 })}</Line>)}
    {known.marks.map((mark) => <Line key={mark.markId} column="KNOWN TO YOU" testID={'lim-mark-' + mark.markId}>{record(mark.status, { mark: mark.name })}</Line>)}
    {known.alertLevel !== null && <Line column="KNOWN TO YOU" testID="lim-rung">{responseText(known.alertLevel)}</Line>}
  </ReferencePanel>;
}
