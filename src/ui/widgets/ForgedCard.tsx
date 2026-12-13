/**
 * The forged note's card (#696): a third note at the place in the last life's hand, read from the engine's `forgedNote`.
 * [ TAKE UP ] shows no price, the one hidden-cost control (DESIGN records the exception); its accessible name frames the
 * payment as the note's claim and begins with the visible words (WCAG 2.5.3, label in name; the spec's "[ TAKE IT UP ]" was not
 * in its name). [ DISCARD ] is free and hides the card for this load and iteration only.
 */
import { CONTENT } from '../../content';
import { forgedNote, pendingStoryNotice, takeUpForgedNote, type ForgedCard as Card } from '../../engine';
import { gameRuntime } from '../../app/session';
import { selectReady, useGameValue } from '../../app/selectors';
import { discardForged, recordForgedOutcome, useForgedDiscarded, useForgedKey } from '../forgedView';
import { Pressable, Text, View } from '../PhaseTheme';
import { useGame } from '../state';
import { palette, theme } from '../theme';

/**
 * Controls that change a meter without showing a price or an effect badge. Exactly one, pinned by a test: a second is a
 * reviewed change (the #658 pattern).
 */
export const HIDDEN_COST_CONTROLS: readonly string[] = ['pforged-take'];

const FORGED = CONTENT.lineage.predecessorNotes?.forged;

function Controls({ card }: { card: Card }) {
  const key = useForgedKey();
  const ready = useGameValue(selectReady);
  const enabled = useGame((game) => takeUpForgedNote(game, CONTENT).ok);
  const blocked = useGame((game) => game.activeDilemmaId !== null || pendingStoryNotice(game) !== null);
  const take = () => {
    const result = gameRuntime.dispatch((game) => takeUpForgedNote(game, CONTENT));
    if (result.ok) recordForgedOutcome(key, card.held.id);
  };
  return <>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Pressable testID="pforged-take" accessibilityRole="button" accessibilityLabel={card.takeUpLabel} disabled={!ready || !enabled}
        style={[theme.button, (!ready || !enabled) && theme.disabled]} onPress={take}>
        <Text style={theme.text}>[ TAKE UP ]</Text>
      </Pressable>
      <Pressable testID="pforged-discard" accessibilityRole="button" accessibilityLabel={FORGED?.discardLabel ?? 'Discard'}
        style={theme.button} onPress={() => { discardForged(key); }}>
        <Text style={theme.text}>[ DISCARD ]</Text>
      </Pressable>
    </View>
    {blocked && <Text testID="pforged-blocked" style={theme.muted}>{FORGED?.blockedLine}</Text>}
  </>;
}

export default function ForgedCard() {
  const text = useGame((game) => JSON.stringify(forgedNote(game, CONTENT)));
  const discarded = useForgedDiscarded();
  const card = JSON.parse(text) as Card | null;
  if (card === null || discarded) return null;
  return <View testID="pforged" style={{ borderLeftWidth: 3, borderColor: palette.accent, padding: 12, gap: 8 }}>
    <Text testID="pforged-claim" style={[theme.muted, { fontStyle: 'italic' }]}>in the hand of {card.hand} // {card.where}</Text>
    <Text testID="pforged-text" style={theme.text}>{card.text}</Text>
    <Controls card={card} />
  </View>;
}
