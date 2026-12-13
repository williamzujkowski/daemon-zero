/**
 * The observed-play reference (#659), folded under the run table once a tell is learned: the tells this lineage can read,
 * with what each state means. They stay on CORE under the model card spec's fallback (revision 5 B5, #690): shown on the
 * find card, the meanings pushed its last answer out of the first view at 390x844 (docs/UI-SIZES.md). The signs it has
 * lost (#671) moved to the card's Evaluations, and its sources to the card's Sources (#678). Read-only.
 */
import { CONTENT } from '../content';
import { learnedTells, type LearnedTell } from '../engine';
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

export default function ObservedPlay() {
  // Without a tell known there is nothing left here to fold: the sources and the retired signs are on the model card. The
  // condition reads the same query the fold renders, so the two cannot disagree.
  const any = useGame((game) => learnedTells(game, CONTENT).length > 0);
  if (!any) return null;
  return <ReferencePanel id="observed-play" title="REFERENCE // FINDS AND SIGNS">
    <Tells />
  </ReferencePanel>;
}
