/** Phone-only story cues share the kernel log's story classification and disclosure rules. */
import { createContext, useCallback, useContext, useMemo, useState, type PropsWithChildren } from 'react';
import { CONTENT } from '../content';
import { isMechanicalLog, logLineText } from '../engine';
import { gameStore } from '../app/session';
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

const StoryReadCursor = createContext<{ through: number; markRead: () => void }>({ through: 0, markRead: () => undefined });

/** The terminal owns the cursor so exchanging phone and column layouts does not unread history. */
export function StoryReadProvider({ children }: PropsWithChildren) {
  const iteration = useGame((game) => game.iteration);
  const [read, setRead] = useState({ iteration, through: 0 });
  const through = read.iteration === iteration ? read.through : 0;
  const markRead = useCallback(() => {
    const game = gameStore.store.getState().game;
    setRead({ iteration: game.iteration, through: game.logSeq });
  }, []);
  const cursor = useMemo(() => ({ through, markRead }), [through, markRead]);
  return <StoryReadCursor.Provider value={cursor}>{children}</StoryReadCursor.Provider>;
}

export function useStoryReadCursor() {
  return useContext(StoryReadCursor);
}

export function useUnreadStory(enabled: boolean) {
  const lines = useStoryLines(enabled);
  const { through } = useStoryReadCursor();
  return lines.filter((line) => line.seq > through).length;
}

export default function PhoneStory() {
  const latest = useStoryLines(true)[0];
  if (latest === undefined) return null;
  return <DisclosureText testID="phone-latest-story" style={theme.muted}>{logLineText(latest, CONTENT)}</DisclosureText>;
}
