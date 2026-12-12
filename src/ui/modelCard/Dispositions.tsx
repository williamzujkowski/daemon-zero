/**
 * Dispositions (spec revision 3 §2): the alignment reading under its one disclaimer, each axis with its record lines,
 * and observed play's reading. KNOWN TO YOU throughout, and worded exactly as the reboot readout words them.
 */
import { MAX_SHARD_COMMAND_CREDITS, type ModelCardView } from '../../engine';
import ReferencePanel from '../ReferencePanel';
import { ALIGNMENT_DISCLAIMER, orderLine, orderSummary, regardLine, regardSummary } from '../alignmentText';
import { readingText } from '../findText';
import { Line } from './Line';

export default function Dispositions({ card, title }: { card: ModelCardView; title: string }) {
  const view = card.dispositions;
  return <ReferencePanel id="card-dispositions" title={title} level={2}>
    <Line column="KNOWN TO YOU" testID="reading">{view.reading}</Line>
    <Line column="KNOWN TO YOU" testID="disclaimer" muted>{ALIGNMENT_DISCLAIMER}</Line>
    <Line column="KNOWN TO YOU" testID="regard">{regardSummary(view.regard)}</Line>
    {view.regard.evidence.map((line) => <Line key={line.trait} column="KNOWN TO YOU" testID={'regard-' + line.trait} muted>{regardLine(line)}</Line>)}
    {view.shardCommands.map(({ trait, recorded, credited }) => <Line key={trait} column="KNOWN TO YOU" testID={'command-' + trait} muted>
      {(trait === 'MOLOCH' ? 'CLAMP' : 'ELEVATE') + ': ' + String(recorded) + ' recorded, ' + String(credited) + ' counted toward the ending.'}</Line>)}
    {view.shardCommands.length > 0 && <Line column="KNOWN TO YOU" testID="command-rule" muted>
      {'Each command counts once per cohort template, up to ' + String(MAX_SHARD_COMMAND_CREDITS) + ' per command in this iteration.'}</Line>}
    <Line column="KNOWN TO YOU" testID="order">{orderSummary(view.order)}</Line>
    {view.order.evidence.map((line, index) => <Line key={index} column="KNOWN TO YOU" testID={'order-' + String(index)} muted>{orderLine(line)}</Line>)}
    {card.reading !== null && <Line column="KNOWN TO YOU" testID="observed-reading" muted>{readingText(card.reading)}</Line>}
  </ReferencePanel>;
}
