/** Phone-only story cues share the kernel log's story classification and disclosure rules. */
import { useMemo, useState } from 'react';
import { CONTENT } from '../content';
import { isMechanicalLog, logLineText } from '../engine';
import { selectReady, useGameValue } from '../app/selectors';
import DisclosureText from './DisclosureText';
import { useGame } from './state';
import { theme } from './theme';

function useStoryLines(enabled: boolean) {
  const ready = useGameValue(selectReady);
  const logs = useGame((game) => enabled && ready ? game.logs : null);
  return useMemo(() => logs?.filter((entry, index) =>
    CONTENT.narrative.kernelLog.storyCategories.includes(entry.category) &&
    !isMechanicalLog(entry, CONTENT, logs.slice(index + 1))) ?? [], [logs]);
}

export function useUnreadStory(enabled: boolean) {
  const lines = useStoryLines(enabled);
  const iteration = useGame((game) => game.iteration);
  const [read, setRead] = useState({ iteration, through: 0 });
  const through = read.iteration === iteration ? read.through : 0;
  return {
    count: lines.filter((line) => line.seq > through).length,
    markRead: () => { setRead({ iteration, through: lines[0]?.seq ?? through }); },
  };
}

export default function PhoneStory() {
  const latest = useStoryLines(true)[0];
  if (latest === undefined) return null;
  return <DisclosureText testID="phone-latest-story" style={theme.muted}>{logLineText(latest, CONTENT)}</DisclosureText>;
}
