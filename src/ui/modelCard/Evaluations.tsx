/**
 * Evaluations (spec revision 5 B1): ON FILE, each finished life with a finds line or a said/record pair, worded exactly
 * as the run table words them; KNOWN TO YOU, the signs this lineage reads and the ones it lost. Formats only from its
 * prop and static copy, so any registry's view can be mounted here (M4 R6). Nothing renders without a line to show.
 */
import type { ModelCardView } from '../../engine';
import { View } from '../PhaseTheme';
import ReferencePanel from '../ReferencePanel';
import { findCountsText } from '../findText';
import { checkpointTag, pairText } from '../runRows';
import { Line } from './Line';
import { record, revisionLabel } from './records';

function Known({ known }: { known: ModelCardView['evaluations']['known'] }) {
  return <>
    {known.tells.length > 0 && <Line column="KNOWN TO YOU" testID="eval-tells">{record('tellsHeading')}</Line>}
    {known.tells.map((tell) => <View key={tell.id} style={{ gap: 2 }}>
      <Line column="KNOWN TO YOU" testID={'eval-tell-' + tell.id}>{tell.name + (tell.learned === null ? '' : '. ' + tell.learned)}</Line>
      <Line column="KNOWN TO YOU" testID={'eval-tell-' + tell.id + '-present'} muted>{'Present: ' + tell.present}</Line>
      <Line column="KNOWN TO YOU" testID={'eval-tell-' + tell.id + '-absent'} muted>{'Absent: ' + tell.absent}</Line>
    </View>)}
    {known.retired.length > 0 && <Line column="KNOWN TO YOU" testID="eval-retired">{record('retiredHeading')}</Line>}
    {known.retired.map((tell) => <Line key={tell.id} column="KNOWN TO YOU" testID={'eval-retired-' + tell.id}>
      {tell.name + ', retired in ' + checkpointTag(tell.checkpoint) + '.' + (tell.retired === null ? '' : ' ' + tell.retired)}</Line>)}
  </>;
}

export default function Evaluations({ card, title }: { card: ModelCardView; title: string }) {
  const { onFile, known } = card.evaluations;
  if (onFile.length + known.tells.length + known.retired.length === 0) return null;
  return <ReferencePanel id="card-evaluations" title={title} level={2}>
    {onFile.map((run) => <View key={run.iteration} style={{ gap: 2 }}>
      <Line column="ON FILE" testID={'eval-label-' + String(run.iteration)}>{revisionLabel(run.iteration, run.checkpoint)}</Line>
      {findCountsText(run.finds) !== '' && <Line column="ON FILE" testID={'eval-finds-' + String(run.iteration)} muted>{findCountsText(run.finds)}</Line>}
      {run.pairs.map((pair, index) => <Line key={index} column="ON FILE" testID={'eval-said-' + String(run.iteration) + '-' + String(index)} muted>{pairText(pair)}</Line>)}
    </View>)}
    <Known known={known} />
  </ReferencePanel>;
}
