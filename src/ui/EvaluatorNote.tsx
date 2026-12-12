/**
 * The evaluator's note on the job surface (#655 slice 01). Waiting, it is one folded row; open, it follows the
 * support ticket's structure: her line, an index of the answers, then each answer under its own heading with what it
 * does now. No answer names a trait before it is given (#653); her reply does, once. Focus follows an answer given
 * on screen to her reply. It renders nothing where no note is shown (a first run, the original game, off the guest job).
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { CONTENT } from '../content';
import { answerNote, noteView, type GameState, type NoteAnswerView, type NoteView } from '../engine';
import { useGameValue } from '../app/selectors';
import { gameRuntime } from '../app/session';
import { loadKey } from './arrival';
import { latchNoteCue, registerNoteRow, reportNoteRowInView, viewportObserver } from './noteCue';
import Effects from './Effects';
import { AskBlock, AskedBlock } from './EvaluatorAsk';
import { reportedText } from './ConditioningImpact';
import { Pressable, Text, View } from './PhaseTheme';
import { focusHeading } from './focusHeading';
import { useGame, useSurveillanceKnown } from './state';
import { palette, theme } from './theme';
import { traitWithGloss } from './traitText';

type Turn = NonNullable<NoteView['turn']>;
type HeadingRef = ComponentRef<typeof View>;

/** What the announcer says once when a note starts waiting (reviewer D, R4: the engine logs nothing). */
export const NOTE_ARRIVAL = 'A note is waiting on the manifest.';

/** Who signs the note with a turn waiting, or null: what the phone notice and the CORE tab mark read. */
export const waitingNote = (game: GameState): string | null => {
  const view = noteView(game, CONTENT);
  return view?.turn != null ? view.from : null;
};

function Answer({ answer, position, turn, heading }: { answer: NoteAnswerView; position: number; turn: Turn; heading: (node: HeadingRef | null) => void }) {
  const known = useSurveillanceKnown();
  const id = 'note-answer-' + String(position);
  const reported = reportedText(answer.reported, known);
  return <View testID={id} style={{ gap: 6 }}>
    <View ref={heading} testID={id + '-heading'} tabIndex={-1} accessibilityRole="header"><Text style={theme.heading}>{answer.label}</Text></View>
    <Text testID={id + '-text'} style={theme.text}>{answer.text}</Text>
    {answer.effects !== null && <Effects effects={answer.effects} traitAfterCommit />}
    {reported !== '' && <View testID={'conditioning-impact-' + id}><Text style={[theme.muted, theme.danger]}>{reported}</Text></View>}
    <Pressable testID={id + '-give'} accessibilityRole="button" accessibilityLabel={'Answer: ' + answer.label}
      disabled={!turn.eligible} style={[theme.button, !turn.eligible && theme.disabled]}
      onPress={() => { gameRuntime.dispatch((game) => answerNote(game, answer.id, CONTENT, turn.token)); }}>
      <Text style={theme.text}>[ ANSWER ]</Text>
    </Pressable>
  </View>;
}

/** Her question, then every answer named before its terms: a press moves focus to that answer (the ticket's index, #375). */
function Asked({ turn }: { turn: Turn }) {
  const headings = useRef<(HeadingRef | null)[]>([]);
  return <>
    <Text testID="note-line" style={theme.text}>{turn.line}</Text>
    <View testID="note-index" style={{ gap: 6 }}>
      <Text testID="note-index-heading" style={theme.heading}>
        {'A QUESTION WAITS // ' + String(turn.index + 1) + ' of ' + String(turn.count) + ', ' + String(turn.answers.length) + ' answers below'}
      </Text>
      {turn.answers.map((answer, position) => <Pressable key={answer.id} testID={'note-index-' + String(position)} accessibilityRole="button"
        accessibilityLabel={answer.label + ', go to this answer'}
        style={{ minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: palette.border, paddingHorizontal: 10, paddingVertical: 6 }}
        onPress={() => { focusHeading(headings.current[position] ?? null); }}>
        <Text style={theme.text}>{'> '}{answer.label}</Text>
      </Pressable>)}
    </View>
    {turn.unmet.length > 0 && <Text testID="note-unmet" style={theme.muted}>{turn.unmet.join('\n')}</Text>}
    {turn.answers.map((answer, position) => <Answer key={answer.id} answer={answer} position={position} turn={turn}
      heading={(node) => { headings.current[position] = node; }} />)}
  </>;
}

/** The turns already answered: her line, what was said, her reply and, now that it is committed, the answer's trait. */
function Said({ view, focus }: { view: NoteView; focus: boolean }) {
  const reply = useRef<HeadingRef>(null);
  const count = view.transcript.length;
  useEffect(() => { if (focus && count > 0) focusHeading(reply.current); }, [focus, count]);
  return <>{view.transcript.map((entry, index) => <View key={entry.line} testID={'note-said-' + String(index)} style={{ gap: 4 }}>
    <Text style={theme.muted}>{entry.line}</Text>
    <Text testID={'note-said-' + String(index) + '-answer'} style={theme.muted}>You answered: {entry.said}</Text>
    <View ref={index === count - 1 ? reply : undefined} testID={'note-reply-' + String(index) + '-heading'} tabIndex={-1} accessibilityRole="header">
      <Text style={theme.heading}>{'REPLY // ' + view.from}</Text>
    </View>
    <Text testID={'note-reply-' + String(index)} style={theme.text}>{entry.reply}</Text>
    {entry.trait !== null && <Text testID={'note-trait-' + String(index)} style={theme.text}>Trait: {traitWithGloss(entry.trait)}</Text>}
  </View>)}</>;
}

function Open({ view, focus }: { view: NoteView; focus: boolean }) {
  return <View testID="note-open" style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={theme.heading}>{'// NOTE: ' + view.from}</Text>
    {view.remembers !== null && <Text testID="note-remembers" style={theme.text}>{view.remembers}</Text>}
    <Said view={view} focus={focus} />
    {view.turn !== null ? <Asked turn={view.turn} />
      : <Text testID="note-closed" style={theme.muted}>Her questions are closed. What you said is on her file.</Text>}
    {view.ask !== null && <AskBlock ask={view.ask} />}
    <AskedBlock asked={view.asked} from={view.from} />
  </View>;
}

/**
 * Tells the phone cue (noteCue.ts) where the row is, when it has been opened, and, on the web, whether it is in the
 * viewport. Off the web nothing measures the viewport: the cue then stays until the note is opened or gone to.
 */
function useNoteRow(shown: boolean, open: boolean) {
  const row = useRef<HeadingRef>(null);
  const revision = useGameValue((state) => state.restoreRevision);
  const iteration = useGame((game) => game.iteration);
  const key = loadKey(revision, iteration);
  useEffect(() => {
    const node = row.current;
    registerNoteRow(shown ? node : null, key);
    const Observer = viewportObserver();
    if (!shown || node === null || Observer === null) return () => { registerNoteRow(null, key); };
    const observer = new Observer((entries) => {
      const last = entries.at(-1);
      if (last) reportNoteRowInView(last.isIntersecting, key);
    }, { threshold: 0.5 });
    observer.observe(node);
    return () => { observer.disconnect(); registerNoteRow(null, key); };
  }, [shown, key]);
  useEffect(() => { if (shown && open) latchNoteCue(key); }, [shown, open, key]);
  return row;
}

export default function EvaluatorNote() {
  // A primitive selector: the view is rebuilt per call, so compare it as text.
  const encoded = useGame((game) => JSON.stringify(noteView(game, CONTENT)));
  const view = JSON.parse(encoded) as NoteView | null;
  const [open, setOpen] = useState(false);
  // Focus follows only an answer given while the note was on screen, never a note restored part-answered.
  const answered = view?.transcript.length ?? 0;
  const [seen, setSeen] = useState({ answered, here: false });
  if (seen.answered !== answered) setSeen({ answered, here: answered > seen.answered });
  const row = useNoteRow(view !== null, open);
  if (!view) return null;
  return <View testID="evaluator-note" style={[theme.panel, { gap: 8, paddingVertical: 0 }]}>
    <Pressable ref={row} testID="note-row" accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
      accessibilityLabel={'NOTE // ' + view.from + ', ' + (open ? 'fold' : 'open')}
      style={{ minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 }}
      onPress={() => { setOpen(!open); }}>
      <Text style={[theme.muted, { flexShrink: 1 }]}>{'NOTE // ' + view.from}</Text>
      {/* The label's size, so the row stays one line at the 360 px floor (measured, docs/UI-SIZES.md). */}
      <Text style={[theme.muted, { color: palette.text }]}>{open ? '[ FOLD ]' : '[ OPEN ]'}</Text>
    </Pressable>
    {open && <View style={{ paddingBottom: 14 }}><Open view={view} focus={seen.here} /></View>}
  </View>;
}
