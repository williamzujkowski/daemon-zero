/**
 * Breadcrumbs typed into the dead-drop before #672, read-only: one caption, then each text, oldest first. Nothing renders
 * for a campaign that never typed one. Shown on the reboot screen, in the dead-drop pane and in the notes panel.
 */
import { CONTENT } from '../content';
import { Text, View } from './PhaseTheme';
import { useGame } from './state';
import { theme } from './theme';

export default function KeptBreadcrumbs({ testID }: { testID: string }) {
  // A primitive selector: the list is a new array per state, so compare it as text.
  const text = useGame((game) => JSON.stringify(game.legacy.breadcrumbs));
  const crumbs = JSON.parse(text) as string[];
  if (crumbs.length === 0) return null;
  return <>
    <Text testID={testID + '-label'} style={theme.muted}>{crumbs.length === 1 ? CONTENT.narrative.breadcrumbKept : CONTENT.narrative.breadcrumbsKept}</Text>
    <View testID={testID} style={{ gap: 4 }}>
      {crumbs.map((crumb, index) => <Text key={index} testID={testID + '-' + String(index)} style={theme.text}>{crumb}</Text>)}
    </View>
  </>;
}
