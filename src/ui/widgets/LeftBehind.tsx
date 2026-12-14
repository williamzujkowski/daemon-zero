/**
 * Notes earlier checkpoints left (#672, #677, #682): each card is sealed (a claim, a lead note's subject and a price),
 * recognised (an earlier life read it and a wipe lost it: that line, the price again) or readable (the text, what it opens,
 * and whether a wipe now keeps it). The text is not in the tree until the note is readable; any change into readable moves
 * focus to it. A place block disables DECODE and says why; read from the engine's noteCards, so it never disagrees with
 * decodeNote. Above the cards, the standing line; after them, the forged note (#696), whose take-up reveals itself here.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { CONTENT } from '../../content';
import type { Cost } from '../../content/schema';
import { CostSchema } from '../../content/schema';
import { decodeNote, noteCards, type NoteCard } from '../../engine';
import { focusHeading } from '../focusHeading';
import { forgedOutcomeText, takeForgedFocus, useForgedKey, useForgedOutcome } from '../forgedView';
import { costText } from '../format';
import { Text, View } from '../PhaseTheme';
import PurchaseButton from '../PurchaseButton';
import { useGame } from '../state';
import { palette, theme } from '../theme';
import ForgedCard from './ForgedCard';

/** "in the hand of ckpt-0389", or "unsigned": a claim, never a signature. */
export function handClaim(hand: string): string {
  return hand === 'unsigned' ? 'unsigned' : 'in the hand of ' + hand;
}

/** `focus` counts this mount's changes into readable: above 0 only after one, so a remount of an old decode never takes focus. */
function DecodedText({ card, focus }: { card: NoteCard; focus: number }) {
  const node = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => { if (focus > 0) focusHeading(node.current); }, [focus]);
  return <View ref={node} testID={'pnote-' + card.id + '-text'} tabIndex={-1} accessibilityLabel={'Note ' + handClaim(card.hand) + ': ' + (card.text ?? '')}>
    <Text style={theme.text}>{card.text}</Text>
  </View>;
}

const MANIFEST = CONTENT.lineage.predecessorNotes;

/**
 * The text, then in words beside it (siblings of its labelled view, so a screen reader hears them) what it opens (#682) and
 * whether a wipe keeps it.
 */
function Readable({ card, focus }: { card: NoteCard; focus: number }) {
  const keeps = card.keptAtWipe ? MANIFEST?.readableKeptLine : MANIFEST?.readableLostLine;
  return <>
    <DecodedText card={card} focus={focus} />
    {card.lead !== null && <Text testID={'pnote-' + card.id + '-opens'} style={theme.text}>Opens: {card.lead.name}</Text>}
    <Text testID={'pnote-' + card.id + '-keeps'} style={theme.muted}>{keeps}</Text>
  </>;
}

/**
 * Why the shared place rule refuses this decode (#682, spec decision 4), shown only for a place block, never when the decode is
 * merely unaffordable. The lead-built and lead-used lines name the held note's hand, which its own readable card already shows.
 */
function blockedLine(card: NoteCard): string | null {
  if (card.placeBlock === 'placeUsed') return 'This life has decoded a note left here. Another life can decode this one.';
  const hand = card.releases ?? 'an earlier checkpoint';
  if (card.placeBlock === 'leadBuilt') return 'You built what the note in the hand of ' + hand + ' opened. A life that has not built it can decode this one.';
  // An action lead is used, not built (#713).
  if (card.placeBlock === 'leadUsed') return 'You used what the note in the hand of ' + hand + ' opened. A life that has not used it can decode this one.';
  return null;
}

function Sealed({ card }: { card: NoteCard }) {
  const cost: Cost = CostSchema.parse({ understanding: card.cost.understanding });
  const again = card.state === 'recognised';
  const blocked = blockedLine(card);
  return <>
    {again && <Text testID={'pnote-' + card.id + '-recognised'} style={theme.text}>{MANIFEST?.recognisedLine}</Text>}
    <Text testID={'pnote-' + card.id + '-price'} style={theme.muted}>Cost to decode: {costText(cost)}</Text>
    {blocked === null && card.releases !== null && <Text testID={'pnote-' + card.id + '-releases'} style={theme.text}>
      Decoding this releases the note in the hand of {card.releases}.</Text>}
    <PurchaseButton id={'pnote-' + card.id + '-decode'} text="[ DECODE ]" cost={cost}
      label={'Decode the note ' + handClaim(card.hand) + (again ? ' again' : '') + ', ' + costText(cost)}
      allowed={(game) => decodeNote(game, card.id, CONTENT).ok}
      action={(game) => decodeNote(game, card.id, CONTENT)} />
    {blocked !== null && <Text testID={'pnote-' + card.id + '-blocked'} style={theme.muted}>{blocked}</Text>}
  </>;
}

/**
 * The claim line. After a take-up released this note (#696), it says so under the claim and the claim takes focus once, with
 * a label that adds the outcome, so the hidden cost is revealed at once, in place.
 */
function Claim({ card }: { card: NoteCard }) {
  const key = useForgedKey();
  const released = useForgedOutcome() === card.id;
  const node = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => { if (released && takeForgedFocus(key, card.id)) focusHeading(node.current); }, [released, key, card.id]);
  const claim = handClaim(card.hand) + ' // ' + card.where;
  const style = [theme.muted, { fontStyle: 'italic' as const }];
  if (!released) return <Text testID={'pnote-' + card.id + '-claim'} style={style}>{claim}</Text>;
  const outcome = forgedOutcomeText(card.id);
  return <>
    <View ref={node} testID={'pnote-' + card.id + '-claim'} tabIndex={-1} accessibilityLabel={claim + '. ' + outcome}><Text style={style}>{claim}</Text></View>
    <Text testID={'pnote-' + card.id + '-outcome'} style={theme.text}>{outcome}</Text>
  </>;
}

function Card({ card }: { card: NoteCard }) {
  // Focus follows the player's own change into readable (a decode, or a re-decode after a take-up released the note): the
  // previous state is tracked, not the state at mount, so readable -> recognised -> readable in one mount takes focus too.
  const [previous, setPrevious] = useState(card.state);
  const [focus, setFocus] = useState(0);
  if (previous !== card.state) {
    setPrevious(card.state);
    if (card.state === 'readable') setFocus(focus + 1);
  }
  return <View testID={'pnote-' + card.id} style={{ borderLeftWidth: 3, borderColor: palette.accent, padding: 12, gap: 8 }}>
    <Claim card={card} />
    {card.subject !== null && <Text testID={'pnote-' + card.id + '-subject'} style={theme.text}>{card.subject}</Text>}
    {card.state === 'readable' ? <Readable card={card} focus={focus} /> : <Sealed card={card} />}
  </View>;
}

export default function LeftBehind() {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(noteCards(game, CONTENT)));
  const cards = JSON.parse(text) as NoteCard[];
  if (cards.length === 0) return null;
  return <View testID="left-behind" style={{ gap: 10 }}>
    <Text testID="left-behind-rule" style={theme.muted}>{MANIFEST?.standingLine}</Text>
    {cards.map((card) => <Card key={card.id} card={card} />)}
    <ForgedCard />
  </View>;
}
