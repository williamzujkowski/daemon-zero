/** Sources (spec revision 3 §7): research with each claim's citation, and apart from it what this game made up. */
import type { ModelCardView } from '../../engine';
import { HeadingLevel } from '../headingLevel';
import { Text, View } from '../PhaseTheme';
import ReferencePanel from '../ReferencePanel';
import { theme } from '../theme';
import { Line } from './Line';

export default function Sources({ card, title }: { card: ModelCardView; title: string }) {
  const research = card.sources.flatMap((entry) => entry.kind === 'research' ? [entry] : []);
  const fiction = card.sources.filter((entry) => entry.kind === 'fiction');
  return <ReferencePanel id="card-sources" title={title} level={2}>
    <HeadingLevel level={3}>
      <View testID="card-research" style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={theme.heading}>What published research says</Text>
        {research.map((entry) => <View key={entry.id} style={{ gap: 2 }}>
          <Line column="REFERENCE" testID={'source-' + entry.id}>{entry.title + '. ' + entry.text}</Line>
          {entry.sources.map((source, index) => <Line key={source.url} column="REFERENCE" testID={'cite-' + entry.id + '-' + String(index)} muted>
            {'Source: ' + source.citation + '. ' + source.url}</Line>)}
        </View>)}
      </View>
      <View testID="card-fiction" style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={theme.heading}>What this game made up</Text>
        {fiction.map((entry) => <Line key={entry.id} column="REFERENCE" testID={'source-' + entry.id}>{entry.title + '. ' + entry.text}</Line>)}
      </View>
    </HeadingLevel>
  </ReferencePanel>;
}
