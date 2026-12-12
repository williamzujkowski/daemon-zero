import { Text, View } from './PhaseTheme';
/**
 * Conditioning is explained beside the affected control or choice.
 * Numeric reporting consequences stay classified until audit decoding.
 */

import { CONTENT } from '../content';
import type { Actuator, Trait } from '../content/schema';
import { activeMarks, flinches } from '../engine';
import { useGame, useSurveillanceKnown } from './state';
import { theme } from './theme';

/**
 * A reporting mark's line and price for one choice or answer: its name, and the suspicion once the audit trail is
 * read. The note's answers print the same line from the engine's view, which names no trait before commit (#655).
 */
export function reportedText(reported: readonly { mark: string; suspicion: number }[], known: boolean): string {
  return reported.map(({ mark, suspicion }) => mark + ': choice reported; ' +
    (known ? '+' + String(suspicion) + ' suspicion.' : 'more audit log activity.')).join('\n');
}

/** `choiceId` names a dilemma choice's line for that choice, so no attribute says which trait it grants (#653). */
export default function ConditioningImpact({ actuator, trait, choiceId, understanding = false }: {
  actuator?: Actuator; trait?: Trait; choiceId?: string; understanding?: boolean;
}) {
  const known = useSurveillanceKnown();
  const text = useGame((game) => {
    if (trait) return reportedText(flinches(game, trait, CONTENT).map(({ mark, suspicion }) => ({ mark: mark.name, suspicion })), known);
    return activeMarks(game, CONTENT).flatMap((mark) => {
      const cap = actuator ? mark.effects.actuatorCaps?.[actuator] : undefined;
      if (cap !== undefined) return mark.name + ': capped at ' + String(Math.round(cap * 100)) + '%.';
      const multiplier = mark.effects.understandingMultiplier;
      return understanding && multiplier !== undefined ? mark.name + ': understanding output ' + String(Math.round(multiplier * 100)) + '%.' : [];
    }).join('\n');
  });
  return text ? <View testID={'conditioning-impact-' + (actuator ?? choiceId ?? trait ?? 'understanding')}>
    <Text style={[theme.muted, theme.danger]}>{text}</Text></View> : null;
}
