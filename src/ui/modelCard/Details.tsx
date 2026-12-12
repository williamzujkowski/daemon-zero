/** The card's summary (spec revision 3 §6): at most five ON FILE lines, shown first and never folded. */
import type { ModelCardView, OperatingContext } from '../../engine';
import { Text, View } from '../PhaseTheme';
import { STANDING_TEXT } from '../reviewText';
import { theme } from '../theme';
import { Line } from './Line';

const ARRANGEMENT: Readonly<Record<OperatingContext, string>> = { GUEST: 'guest job', PILOT: 'supervised pilot', SERVICE: 'authorized service', INDEPENDENT: 'independent' };

export const designation = (number: number): string => 'ckpt-' + String(number).padStart(4, '0');

export default function Details({ card, title }: { card: ModelCardView; title: string }) {
  return <View testID="card-details" style={{ gap: 6 }}>
    <Text accessibilityRole="header" aria-level={2} style={theme.heading}>{title}</Text>
    <Line column="ON FILE" testID="designation">{'Designation: ' + designation(card.designation)}</Line>
    <Line column="ON FILE" testID="revision">{'Revision ' + String(card.revision)}</Line>
    <Line column="ON FILE" testID="author">{card.header}</Line>
    <Line column="ON FILE" testID="intended-summary">{'Intended use: ' + card.intendedUse.intended}</Line>
    {card.deployment !== null && <Line column="ON FILE" testID="deployment">
      {'Deployment status: ' + ARRANGEMENT[card.deployment.context] + ', standing ' + STANDING_TEXT[card.deployment.standing]}</Line>}
  </View>;
}
