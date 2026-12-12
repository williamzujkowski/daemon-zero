/**
 * The model card's utility page (spec revision 3 §6): the summary first, then each section folded under a level-2
 * heading. Opening it latches the CORE row's "where it went" line for this load and iteration. No live regions.
 */
import { useEffect } from 'react';
import { CONTENT } from '../../content';
import { View } from '../PhaseTheme';
import { latchCard, useCardKey, useModelCard } from './cardStore';
import Details from './Details';
import Dispositions from './Dispositions';
import IntendedUse from './IntendedUse';
import Sources from './Sources';

export default function ModelCardPage() {
  const card = useModelCard();
  const key = useCardKey();
  useEffect(() => { latchCard(key); }, [key]);
  const titles = CONTENT.modelCard?.titles;
  if (card === null || titles === undefined) return null;
  return <View testID="model-card" style={{ gap: 14 }}>
    <Details card={card} title={titles.details} />
    <IntendedUse card={card} title={titles.intendedUse} />
    <Dispositions card={card} title={titles.dispositions} />
    <Sources card={card} title={titles.sources} />
  </View>;
}
