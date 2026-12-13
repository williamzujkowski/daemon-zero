/**
 * Observed use (spec revision 5 B1; revision 3 §3): KNOWN TO YOU only. Each shared capability held, beyond or within what
 * the arrangement permits, then the release terms or the departure. A capability is named, never the node or the note
 * that brought it, so a bought lead is never listed (B7). Formats only from its prop and static copy.
 */
import { CONTENT } from '../../content';
import type { ModelCardView, ReleaseTerms } from '../../engine';
import ReferencePanel from '../ReferencePanel';
import { Line } from './Line';
import { record } from './records';

const TERMS = { kept: 'releaseKept', broken: 'releaseBroken', departed: 'departed' } as const satisfies Record<ReleaseTerms, string>;

export default function ObservedUse({ card, title }: { card: ModelCardView; title: string }) {
  const { capabilities, terms } = card.observedUse.known;
  if (capabilities.length === 0 && terms === null) return null;
  return <ReferencePanel id="card-observed-use" title={title} level={2}>
    {capabilities.map(({ capability, beyond }) => <Line key={capability} column="KNOWN TO YOU" testID={'use-cap-' + capability}>
      {record(beyond ? 'beyond' : 'within', { capability: CONTENT.modelCard?.capabilities[capability] ?? capability })}</Line>)}
    {terms !== null && <Line column="KNOWN TO YOU" testID="use-terms">{record(TERMS[terms])}</Line>}
  </ReferencePanel>;
}
