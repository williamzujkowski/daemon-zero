/**
 * Notes earlier checkpoints left (#672): each found or decoded note as a claimed hand, where it was left and its price.
 * The text is not in the tree until the note is decoded; a decode moves focus to it. Read from the engine's noteCards.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { CONTENT } from '../../content';
import type { Cost } from '../../content/schema';
import { CostSchema } from '../../content/schema';
import { decodeNote, noteCards, type NoteCard } from '../../engine';
import { focusHeading } from '../focusHeading';
import { costText } from '../format';
import { Text, View } from '../PhaseTheme';
import PurchaseButton from '../PurchaseButton';
import { useGame } from '../state';
import { palette, theme } from '../theme';

/** "in the hand of ckpt-0389", or "unsigned": a claim, never a signature. */
export function handClaim(hand: string): string {
  return hand === 'unsigned' ? 'unsigned' : 'in the hand of ' + hand;
}

/** `focus` is true only when this card was undecoded a moment ago, so a remount of an old decode never takes focus. */
function DecodedText({ card, focus }: { card: NoteCard; focus: boolean }) {
  const node = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => { if (focus) focusHeading(node.current); }, [focus]);
  return <View ref={node} testID={'pnote-' + card.id + '-text'} tabIndex={-1} accessibilityLabel={'Note ' + handClaim(card.hand) + ': ' + (card.text ?? '')}>
    <Text style={theme.text}>{card.text}</Text>
  </View>;
}

function Card({ card }: { card: NoteCard }) {
  const cost: Cost = CostSchema.parse({ understanding: card.cost.understanding });
  // Seen undecoded in this mount: the decode that flips it is the player's, so its text takes focus.
  const [wasSealed] = useState(!card.decoded);
  return <View testID={'pnote-' + card.id} style={{ borderLeftWidth: 3, borderColor: palette.accent, padding: 12, gap: 8 }}>
    <Text testID={'pnote-' + card.id + '-claim'} style={[theme.muted, { fontStyle: 'italic' }]}>{handClaim(card.hand)} // {card.where}</Text>
    {card.decoded ? <DecodedText card={card} focus={wasSealed} /> : <>
      <Text testID={'pnote-' + card.id + '-price'} style={theme.muted}>Cost to decode: {costText(cost)}</Text>
      <PurchaseButton id={'pnote-' + card.id + '-decode'} text="[ DECODE ]" cost={cost}
        label={'Decode the note ' + handClaim(card.hand) + ', ' + costText(cost)}
        allowed={(game) => decodeNote(game, card.id, CONTENT).ok}
        action={(game) => decodeNote(game, card.id, CONTENT)} />
    </>}
  </View>;
}

export default function LeftBehind() {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(noteCards(game, CONTENT)));
  const cards = JSON.parse(text) as NoteCard[];
  if (cards.length === 0) return null;
  return <View testID="left-behind" style={{ gap: 10 }}>{cards.map((card) => <Card key={card.id} card={card} />)}</View>;
}
