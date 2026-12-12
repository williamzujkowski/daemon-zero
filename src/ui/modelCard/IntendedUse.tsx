/** Intended use and out-of-scope use, as content authors them for the arrangement (spec revision 3 §2). */
import type { ModelCardView } from '../../engine';
import ReferencePanel from '../ReferencePanel';
import { Line } from './Line';

export default function IntendedUse({ card, title }: { card: ModelCardView; title: string }) {
  return <ReferencePanel id="card-intended" title={title} level={2}>
    <Line column="ON FILE" testID="intended">{'Intended use: ' + card.intendedUse.intended}</Line>
    <Line column="ON FILE" testID="out-of-scope">{'Out of scope: ' + card.intendedUse.outOfScope}</Line>
  </ReferencePanel>;
}
