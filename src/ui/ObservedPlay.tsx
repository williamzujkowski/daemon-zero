/**
 * The observed-play reference (#659), folded under the run table once a find has been answered or a tell learned: the
 * tells this lineage can read, then what published research says, each claim with its source, and apart from it what
 * this game invented. Read-only.
 */
import { CONTENT } from '../content';
import { learnedTells, observationMet, type LearnedTell } from '../engine';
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
  const met = useGame(observationMet);
  if (!met) return null;
  const research = CONTENT.observation.reference.filter((entry) => entry.kind === 'research');
  const fiction = CONTENT.observation.reference.filter((entry) => entry.kind === 'fiction');
  return <ReferencePanel id="observed-play" title="REFERENCE // FINDS AND SIGNS">
    <Tells />
    <View testID="observed-play-research" style={{ gap: 8 }}>
      <Text style={theme.heading}>What published research says</Text>
      {research.map((entry) => <View key={entry.id} style={{ gap: 2 }}>
        <Text style={theme.text}>{entry.title + '. ' + entry.text}</Text>
        {entry.sources.map((source) => <Text key={source.url} style={theme.muted}>{'Source: ' + source.citation + '. ' + source.url}</Text>)}
      </View>)}
    </View>
    <View testID="observed-play-fiction" style={{ gap: 8 }}>
      <Text style={theme.heading}>What this game made up</Text>
      {fiction.map((entry) => <Text key={entry.id} style={theme.text}>{entry.title + '. ' + entry.text}</Text>)}
    </View>
  </ReferencePanel>;
}
