/**
 * Asking the evaluator plainly, inside the open note (#655 slice 02, option B). Before the ask: each request, its basis
 * (a stated reason shown true or false now, or "only your word") and what she does if she agrees, and nothing that
 * depends on her weight. Until this life has answered her, every ask is disabled with one constant line saying why.
 * After it: what was asked and her reply. Positional test ids; no request id reaches the DOM.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { CONTENT } from '../content';
import { askNote, type NoteAskedView, type NoteAskView } from '../engine';
import { gameRuntime } from '../app/session';
import Effects from './Effects';
import { Pressable, Text, View } from './PhaseTheme';
import { focusHeading } from './focusHeading';
import { theme } from './theme';

type HeadingRef = ComponentRef<typeof View>;

/** Shown while this life has given her no answer but a decline: constant, so it says nothing of any history (P-b). */
export const ASK_WAITS = 'She answers those who answer her. Answer one of her questions first.';

/** What a card says of its basis: whether a stated reason holds now, read from this life's state only, or that she has only your word. */
export function reasonText(reason: boolean | null): string {
  if (reason === null) return 'She has only your word: nothing she can check says yes.';
  return reason ? 'Your reason holds now: the record agrees with it.' : 'Your reason does not hold now: the record says otherwise, and she will read it.';
}

export function AskBlock({ ask }: { ask: NoteAskView }) {
  return <View testID="note-ask" style={{ gap: 8 }}>
    <Text testID="note-ask-heading" accessibilityRole="header" style={theme.heading}>ASK HER // once in this note</Text>
    {ask.needsAnswer && <Text testID="note-ask-waits" style={theme.muted}>{ASK_WAITS}</Text>}
    {ask.unmet.length > 0 && <Text testID="note-ask-unmet" style={theme.muted}>{ask.unmet.join('\n')}</Text>}
    {ask.requests.map((request, position) => {
      const id = 'note-ask-' + String(position);
      return <View key={request.id} testID={id} style={{ gap: 6 }}>
        <Text testID={id + '-heading'} accessibilityRole="header" style={theme.heading}>{request.label}</Text>
        <Text testID={id + '-text'} style={theme.text}>{request.text}</Text>
        <Text testID={id + '-reason'} style={[theme.muted, request.reason === false && theme.danger]}>{reasonText(request.reason)}</Text>
        <Text style={theme.muted}>If she agrees:</Text>
        <Effects effects={request.effects} />
        <Text style={theme.muted}>If she does not: nothing changes.</Text>
        <Pressable testID={id + '-give'} accessibilityRole="button" accessibilityLabel={'Ask: ' + request.label}
          disabled={!ask.eligible} style={[theme.button, !ask.eligible && theme.disabled]}
          onPress={() => { gameRuntime.dispatch((game) => askNote(game, request.id, CONTENT, ask.token)); }}>
          <Text style={theme.text}>[ ASK ]</Text>
        </Pressable>
      </View>;
    })}
  </View>;
}

/** What was asked and her reply. Focus moves to the reply only when the ask was made on screen, never on a restore. */
export function AskedBlock({ asked, from }: { asked: NoteAskedView | null; from: string }) {
  const reply = useRef<HeadingRef>(null);
  const [seen, setSeen] = useState({ asked: asked !== null, here: false });
  if (seen.asked !== (asked !== null)) setSeen({ asked: asked !== null, here: asked !== null });
  useEffect(() => { if (seen.here) focusHeading(reply.current); }, [seen.here]);
  if (asked === null) return null;
  return <View testID="note-asked" style={{ gap: 4 }}>
    <Text testID="note-asked-said" style={theme.muted}>You asked: {asked.said}</Text>
    <View ref={reply} testID="note-asked-reply-heading" tabIndex={-1} accessibilityRole="header">
      <Text style={theme.heading}>{'REPLY // ' + from}</Text>
    </View>
    <Text testID="note-asked-reply" style={theme.text}>{asked.reply}</Text>
  </View>;
}
