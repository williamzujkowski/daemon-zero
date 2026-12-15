/**
 * CORE's last block (spec revision 3 §4, slice 01): once the card is available, one 44 px row that opens it. Where the
 * save holds something the BECOMING fold would show (alignment evidence, the fold's own condition), the row carries
 * "WHO YOU ARE BECOMING is on your model card now, under DISPOSITIONS." until the card is first opened in this load
 * and iteration. Whether a player actually saw the fold is not on record, so this is the closest the state can say.
 * While the card is locked, the folded BECOMING panel keeps the slot.
 */
import { CONTENT } from '../../content';
import BecomingNote from '../Becoming';
import { Pressable, Text, View } from '../PhaseTheme';
import { theme } from '../theme';
import { useUtilityScope } from '../useUtilityMenu';
import { requestCard, useBecomingOnRecord, useCardAvailable, useCardLatched, useOpenerFocus } from './cardStore';

export const CARD_LABEL = 'Model card: what the record says about this instance';

export default function CoreCardRow() {
  const available = useCardAvailable();
  const latched = useCardLatched();
  const hadFold = useBecomingOnRecord();
  const { disabled } = useUtilityScope();
  const focusRef = useOpenerFocus('core');
  const moved = CONTENT.modelCard?.sentences.coreMoved;
  if (!available) return <BecomingNote />;
  return <View testID="card-core" style={{ gap: 6 }}>
    {!latched && hadFold && moved !== undefined && <Text testID="card-core-moved" style={theme.muted}>{moved}</Text>}
    <Pressable ref={focusRef} testID="card-open-core" accessibilityRole="button" accessibilityLabel={CARD_LABEL} accessibilityState={{ disabled }}
      disabled={disabled} style={[theme.button, { alignSelf: 'flex-start', maxWidth: '100%' }, disabled && theme.disabled]} onPress={() => { requestCard('core'); }}>
      <Text style={theme.text}>[ MODEL CARD ]</Text>
    </Pressable>
  </View>;
}
