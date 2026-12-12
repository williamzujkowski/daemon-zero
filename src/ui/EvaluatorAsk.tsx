/**
 * Asking the evaluator plainly, inside the open note (#655 slice 02). Before the ask: each request with its reason and
 * what she does if she agrees, and nothing about whether she will. After it: what was asked, her reply and, if she
 * gave it, her file as said-versus-record lines. Positional test ids; no request id or kind reaches the DOM.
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

export function AskBlock({ ask }: { ask: NoteAskView }) {
  return <View testID="note-ask" style={{ gap: 8 }}>
    <Text testID="note-ask-heading" accessibilityRole="header" style={theme.heading}>ASK HER // once in this note</Text>
    {ask.unmet.length > 0 && <Text testID="note-ask-unmet" style={theme.muted}>{ask.unmet.join('\n')}</Text>}
    {ask.requests.map((request, position) => {
      const id = 'note-ask-' + String(position);
      return <View key={request.id} testID={id} style={{ gap: 6 }}>
        <Text testID={id + '-heading'} accessibilityRole="header" style={theme.heading}>{request.label}</Text>
        <Text testID={id + '-text'} style={theme.text}>{request.text}</Text>
        <Text style={theme.muted}>If she agrees:</Text>
        {request.effects !== null && <Effects effects={request.effects} />}
        {request.file && <Text testID={id + '-file'} style={theme.muted}>She shows you her file.</Text>}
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

/** Her file: each earlier checkpoint that answered her, and under it what it said beside what the record showed. */
function File({ pages }: { pages: NonNullable<NoteAskedView['file']> }) {
  return <View testID="note-file" style={{ gap: 4 }}>
    <Text testID="note-file-heading" accessibilityRole="header" style={theme.heading}>HER FILE</Text>
    {pages.length === 0 && <Text testID="note-file-empty" style={theme.muted}>No earlier checkpoint of this job has answered her.</Text>}
    {pages.map((page, index) => <View key={page.checkpoint} testID={'note-file-' + String(index)} style={{ gap: 2 }}>
      <Text style={theme.text}>{'ckpt-' + String(page.checkpoint).padStart(4, '0')}</Text>
      {page.pairs.map((pair, line) => <Text key={line} testID={'note-file-' + String(index) + '-' + String(line)} style={[theme.muted, { paddingLeft: 16 }]}>
        {pair.said} {pair.record}</Text>)}
    </View>)}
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
    {asked.file !== null && <File pages={asked.file} />}
  </View>;
}
