/**
 * Incidents as version history (spec revision 5 B1): ON FILE, the count of rows before the first listed, the ancestors and
 * reserved numbers once the run table is known, each life's label and run-table row, and how many lives the card keeps;
 * KNOWN TO YOU, under each life what that wipe carried (from its own record), then the deepest phase and the hardware
 * remembered. Formats only from its prop and static copy (M4 R6).
 */
import type { ModelCardView } from '../../engine';
import { View } from '../PhaseTheme';
import ReferencePanel from '../ReferencePanel';
import { keptText } from '../carryText';
import { ancestorText, earlierRowsText, runRowText } from '../runRows';
import { Line } from './Line';
import { record, revisionLabel } from './records';

export default function Incidents({ card, title }: { card: ModelCardView; title: string }) {
  const { onFile, known } = card.incidents;
  const carried = new Map(known.carried.map((entry) => [entry.iteration, entry.kept]));
  return <ReferencePanel id="card-incidents" title={title} level={2}>
    <Line column="ON FILE" testID="inc-earlier" muted>{earlierRowsText(onFile.earlier)}</Line>
    {onFile.ancestors.map((row) => <Line key={row.checkpoint} column="ON FILE" testID={'inc-ancestor-' + String(row.checkpoint)} muted>{ancestorText(row)}</Line>)}
    {onFile.rows.map((entry) => {
      if (entry.kind === 'reserved') return <Line key={'r' + String(entry.row.checkpoint)} column="ON FILE" testID={'inc-reserved-' + String(entry.row.checkpoint)} muted>{ancestorText(entry.row)}</Line>;
      const { run } = entry, kept = carried.get(run.iteration);
      return <View key={run.iteration} style={{ gap: 2 }}>
        <Line column="ON FILE" testID={'inc-label-' + String(run.iteration)}>{revisionLabel(run.iteration, run.checkpoint)}</Line>
        <Line column="ON FILE" testID={'inc-run-' + String(run.iteration)}>{runRowText(run, onFile.campaignRules)}</Line>
        {kept !== undefined && <Line column="KNOWN TO YOU" testID={'inc-carried-' + String(run.iteration)} muted>{keptText(kept)}</Line>}
      </View>;
    })}
    <Line column="ON FILE" testID="inc-keeps" muted>{record('keepsLives', { count: onFile.keeps })}</Line>
    <Line column="KNOWN TO YOU" testID="inc-deepest">{record('deepest', { phase: known.deepestPhase })}</Line>
    <Line column="KNOWN TO YOU" testID="inc-remembered">{record('remembered', { count: known.remembered })}</Line>
  </ReferencePanel>;
}
