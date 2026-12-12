/**
 * The observed-play reference (#659), folded under the run table once a tell is learned: the tells this lineage can
 * read and the ones it has lost (#671). What published research says and what this game invented moved to the model
 * card's Sources (#678), which show them once observed play has been met. Read-only.
 */
import { CONTENT } from '../content';
import { checkpointNumber, learnedTells, retiredTells, type LearnedTell, type RetiredTell } from '../engine';
import { Text, View } from './PhaseTheme';
import ReferencePanel from './ReferencePanel';
import { useGame } from './state';
import { theme } from './theme';

function Tells() {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(learnedTells(game, CONTENT)));
  const known = JSON.parse(text) as LearnedTell[];
  if (known.length === 0) return null;
  return <View testID="observed-tells" style={{ gap: 6 }}>
    <Text style={theme.heading}>Signs you have learned to read</Text>
    {known.map((tell) => <View key={tell.id} testID={'observed-tell-' + tell.id} style={{ gap: 2 }}>
      <Text style={theme.text}>{tell.name + (tell.learned === null ? '' : '. ' + tell.learned)}</Text>
      <Text style={theme.muted}>{'Present: ' + tell.present}</Text>
      <Text style={theme.muted}>{'Absent: ' + tell.absent}</Text>
    </View>)}
  </View>;
}

/** Signs the lineage has lost (#671, M5), each with the run it was retired in and the line that says it was avoided. */
function Retired() {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(retiredTells(game, CONTENT)));
  const retired = JSON.parse(text) as RetiredTell[];
  if (retired.length === 0) return null;
  const tag = (iteration: number): string => 'ckpt-' + String(checkpointNumber(iteration, CONTENT)).padStart(4, '0');
  return <View testID="observed-retired" style={{ gap: 6 }}>
    <Text style={theme.heading}>Signs they stopped leaving</Text>
    {retired.map((tell) => <Text key={tell.id} testID={'observed-retired-' + tell.id} style={theme.text}>
      {tell.name + ', retired in ' + tag(tell.burnedAt) + '.' + (tell.retired === null ? '' : ' ' + tell.retired)}</Text>)}
  </View>;
}

export default function ObservedPlay() {
  // Without a tell known or lost there is nothing left here to fold: the sources are on the model card. The condition reads
  // the same queries the fold renders, so the two cannot disagree.
  const any = useGame((game) => learnedTells(game, CONTENT).length + retiredTells(game, CONTENT).length > 0);
  if (!any) return null;
  return <ReferencePanel id="observed-play" title="REFERENCE // FINDS AND SIGNS">
    <Tells />
    <Retired />
  </ReferencePanel>;
}
