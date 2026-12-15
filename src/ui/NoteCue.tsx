/**
 * The phone cue for the evaluator's note (#655 option B; design approvers K, comment 7644302750, and N, comment
 * 7644360574): one pressable row in the chrome while a turn of the note waits and the note's row is outside the
 * viewport, whether or not CORE is the open pane. It is the lowest-priority notice: absent while an omen, a decision,
 * a story notice, the response notice, the alert band or the contact notice shows. It is not a live region (the
 * announcer is the note's only speech), its text never varies, and once the row has been in view, opened or gone to
 * it stays away for that load and iteration.
 */
import { useSyncExternalStore } from 'react';
import { pendingStoryNotice, type GameState } from '../engine';
import { useGameValue } from '../app/selectors';
import { loadKey } from './arrival';
import { waitingContact } from './ContactNotice';
import { waitingNote } from './EvaluatorNote';
import { goToNote, noteCueOpen, noteCueSnapshot, subscribeNoteCue, viewportObserver } from './noteCue';
import { Pressable, Text } from './PhaseTheme';
import { useGame } from './state';
import { palette, theme } from './theme';
import { corporateAlertShown } from './widgets/Corporate';

export const NOTE_CUE_TEXT = 'A note waits on the manifest';

/**
 * A notice that outranks the cue is on screen, as far as the game state says (the response notice reports itself).
 * The contact notice counts only where it is drawn: off CORE (#284), which the chrome says by `contactNotice`.
 */
export function noteCueOutranked(game: GameState, contactNotice: boolean): boolean {
  return game.pendingDilemma !== null || game.activeDilemmaId !== null || pendingStoryNotice(game) !== null
    || (contactNotice && waitingContact(game) !== null) || corporateAlertShown(game);
}

/** Whether this platform can tell that the row is in the viewport. Only the web is wired and verified. */
const measuresViewport = (): boolean => viewportObserver() !== null;

export default function NoteCue({ openCore, contactNotice }: { openCore: () => void; contactNotice: boolean }) {
  const waiting = useGame((game) => waitingNote(game) !== null && !noteCueOutranked(game, contactNotice));
  const revision = useGameValue((state) => state.restoreRevision);
  const iteration = useGame((game) => game.iteration);
  const key = loadKey(revision, iteration);
  // Read through the snapshot so a measurement, a latch or a higher notice re-renders the cue.
  useSyncExternalStore(subscribeNoteCue, noteCueSnapshot, noteCueSnapshot);
  if (!waiting || !noteCueOpen(key, measuresViewport())) return null;
  return <Pressable testID="note-cue" accessibilityRole="button" accessibilityLabel={NOTE_CUE_TEXT + ', go to note'}
    style={{ minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8,
      borderLeftWidth: 3, borderColor: palette.warning, paddingHorizontal: 12 }}
    onPress={() => { if (!goToNote(key)) openCore(); }}>
    <Text style={[theme.muted, { flexShrink: 1 }]}>{NOTE_CUE_TEXT}</Text>
    <Text style={[theme.muted, { color: palette.text }]}>[ GO TO NOTE ]</Text>
  </Pressable>;
}
