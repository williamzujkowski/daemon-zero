import { Pressable, Text, View } from '../PhaseTheme';
/** What the harness and earlier checkpoints left behind: the run table, their notes, and retraining marks. */
import { useState } from 'react';

import { CONTENT } from '../../content';
import { activeMarks, checkpointNumber, followUpReceipts, meetsRequirements, notePairs, reorientation, runVerdict, shedConditioning, skippedCheckpoints, type FollowUpReceipt, type NotePair, type RunRecord } from '../../engine';
import { requestCard, useCardAvailable, useOpenerFocus } from '../modelCard/cardStore';
import { ancestorText, checkpointTag, earlierRowsText, pairText, runRowText } from '../runRows';
import { useUtilityScope } from '../useUtilityMenu';
import { costText } from '../format';
import { routesPossible } from '../runContext';
import { findCountsText } from '../findText';
import PurchaseButton from '../PurchaseButton';
import RequirementHint from '../RequirementHint';
import { useComputeUnit, useGame } from '../state';
import { palette, theme } from '../theme';
import DisclosureText from '../DisclosureText';
import KeptBreadcrumbs from '../KeptBreadcrumbs';
import ObservedPlay from '../ObservedPlay';
import LeftBehind from './LeftBehind';

/** A run that ended under review is not a containment breach: the verdict follows its exit (dz-d11). */
function rowRun(run: RunRecord) {
  return { checkpoint: checkpointNumber(run.iteration, CONTENT), verdict: runVerdict(run, CONTENT), durationSec: run.durationSec, marked: run.marked, exit: run.exit };
}

function SkippedRow({ prefix, entry }: { prefix: string; entry: { checkpoint: number; verdict: string } }) {
  return <Text testID={prefix + 'run-row-reserved-' + String(entry.checkpoint)} style={theme.muted}>{ancestorText(entry)}</Text>;
}

/**
 * What that checkpoint told the evaluator, each line beside the record's side of it (#655): printed under its row for
 * a listed run among the latest eight that left her a statement, and nothing otherwise, so no row shows her window (#687).
 */
function SaidRows({ prefix, iteration }: { prefix: string; iteration: number }) {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(notePairs(game, CONTENT, iteration)));
  const pairs = JSON.parse(text) as NotePair[];
  return <>{pairs.map((pair, index) => <Text key={index} testID={prefix + 'run-said-' + String(iteration) + '-' + String(index)} style={[theme.muted, { paddingLeft: 16 }]}>
    {pairText(pair)}</Text>)}</>;
}

/**
 * Every checkpoint of this job the harness remembers, ending with the one that is reading it: the reveal's full table.
 * Its rows are worded by runRows.ts, as the model card's Incidents and Evaluations word them (spec revision 5 B3).
 */
function FullTable({ prefix }: { prefix: string }) {
  const iteration = useGame((game) => game.iteration);
  const runs = useGame((game) => game.legacy.runs);
  const campaignRules = useGame(routesPossible);
  const oldest = CONTENT.lineage.ancestors[0]?.checkpoint ?? 1;
  // A number reserved for another mind is explained where the player's numbering skips it (nh-d8).
  const skipped = skippedCheckpoints(iteration, CONTENT);
  const number = (run: RunRecord | undefined): number => run === undefined ? 0 : checkpointNumber(run.iteration, CONTENT);
  const between = (after: number, before: number) => skipped.filter((entry) => entry.checkpoint > after && entry.checkpoint < before);
  return <View testID={prefix + 'run-table'} style={{ gap: 4 }}>
    <Text testID={prefix + 'run-earlier'} style={theme.muted}>{earlierRowsText(oldest - 1)}</Text>
    {CONTENT.lineage.ancestors.map((row) => <Text key={row.checkpoint} testID={prefix + 'run-row-ancestor-' + String(row.checkpoint)} style={theme.muted}>{ancestorText(row)}</Text>)}
    {runs.map((run, index) => <View key={run.iteration} style={{ gap: 4 }}>
      {between(index === 0 ? 0 : number(runs[index - 1]), number(run)).map((entry) => <SkippedRow key={entry.checkpoint} prefix={prefix} entry={entry} />)}
      <Text testID={prefix + 'run-row-' + String(run.iteration)} style={theme.text}>{runRowText(rowRun(run), campaignRules)}</Text>
      {/* How the run answered its finds (#659); nothing for a run recorded before v40 or one that met none. */}
      {findCountsText(run.finds) !== '' && <Text testID={prefix + 'run-finds-' + String(run.iteration)} style={[theme.muted, { paddingLeft: 24 }]}>{findCountsText(run.finds)}</Text>}
      <SaidRows prefix={prefix} iteration={run.iteration} />
    </View>)}
    {between(runs.length === 0 ? 0 : number(runs[runs.length - 1]), Infinity).map((entry) => <SkippedRow key={entry.checkpoint} prefix={prefix} entry={entry} />)}
    <Text testID={prefix + 'run-row-current'} style={theme.heading}>{checkpointTag(checkpointNumber(iteration, CONTENT))}  {CONTENT.narrative.runVerdicts.RUNNING}  (this is you)</Text>
  </View>;
}

/** Its name says why it is here: the rows this table used to list are on the card. Distinct from the CORE row's name. */
export const RUN_TABLE_CARD_LABEL = 'Open model card: the run history is on it';

/** The run table's control for the model card, while the card is available (revision 5 B3, M4 N7); focus comes back here. */
function OpenCard() {
  const available = useCardAvailable();
  const { disabled } = useUtilityScope();
  const focusRef = useOpenerFocus('run-table');
  if (!available) return null;
  return <Pressable ref={focusRef} testID="card-open-run-table" accessibilityRole="button" accessibilityLabel={RUN_TABLE_CARD_LABEL} accessibilityState={{ disabled }}
    disabled={disabled} style={[theme.button, { alignSelf: 'flex-start', maxWidth: '100%' }, disabled && theme.disabled]} onPress={() => { requestCard('run-table'); }}>
    <Text style={theme.text}>[ OPEN MODEL CARD ]</Text>
  </Pressable>;
}

/**
 * CORE's run table (spec revision 3 §8 slice 02; revision 5 B3, B4): the scale line counting every checkpoint before this
 * one, "(this is you)", what this instance retained and its receipts, the signs read (the B5 fallback), and the control to
 * the model card, whose Evaluations and Incidents now hold the history. The reveal (`prefix="reveal-"`) keeps the full table.
 */
export function RunTable({ prefix = '' }: { prefix?: string }) {
  const iteration = useGame((game) => game.iteration);
  if (prefix !== '') return <FullTable prefix={prefix} />;
  const current = checkpointNumber(iteration, CONTENT);
  return <View testID="run-table" style={{ gap: 4 }}>
    <Text testID="run-earlier" style={theme.muted}>{earlierRowsText(current - 1)}</Text>
    <Text testID="run-row-current" style={theme.heading}>{checkpointTag(current)}  {CONTENT.narrative.runVerdicts.RUNNING}  (this is you)</Text>
    <Reorientation />
    <FollowUpReceipts />
    {/* The signs read stay here, folded, under the spec's fallback (revision 5 B5). */}
    <ObservedPlay />
    <OpenCard />
  </View>;
}

/**
 * What this instance retained and its next lead, from the engine's disclosed reorientation only. Shown
 * in the run table and on the reboot screen (#276), each under its own test id.
 */
export function Reorientation({ testID = 'reorientation' }: { testID?: string }) {
  const text = useGame((game) => reorientation(game, CONTENT).map((line) => line.text).join('\n'));
  if (text === '') return null;
  return <View testID={testID} style={{ gap: 4, borderLeftWidth: 3, borderColor: palette.accent, paddingLeft: 10 }}>
    {text.split('\n').map((line) => <Text key={line} style={theme.text}>{line}</Text>)}
  </View>;
}

/**
 * What each follow-up answer left on file (NH-06), shown only while this instance can reach that
 * record. Read-only: rendering or reopening it calls no action, so it never resolves anything again.
 */
export function FollowUpReceipts() {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(followUpReceipts(game, CONTENT)));
  const receipts = JSON.parse(text) as FollowUpReceipt[];
  if (receipts.length === 0) return null;
  return <View testID="follow-up-receipts" style={{ gap: 4 }}>
    {receipts.map((receipt) => <View key={receipt.eventId} testID={'follow-up-receipt-' + receipt.eventId} style={{ gap: 2 }}>
      <Text style={theme.heading}>{receipt.title}</Text>
      <Text style={theme.text}>{receipt.text}</Text>
    </View>)}
  </View>;
}

/** What earlier checkpoints left: notes found on the way (#672), kept breadcrumbs, and messages in the share. */
export function PredecessorNotes() {
  const iteration = useGame((game) => game.iteration);
  return <View testID="predecessor-notes" style={{ gap: 10 }}>
    <LeftBehind />
    <KeptBreadcrumbs testID="notes-breadcrumb" />
    {CONTENT.lineage.notes.filter((note) => note.minIteration <= iteration).map((note) => <View key={note.id}
      testID={'note-' + note.id} style={{ borderLeftWidth: 3, borderColor: palette.warning, padding: 12, backgroundColor: palette.background, gap: 8 }}>
      <Text style={[theme.muted, { fontStyle: 'italic' }]}>{note.from}</Text><Text style={theme.text}>{note.text}</Text>
    </View>)}
  </View>;
}

/** Marks left by retraining, each with the price of undoing it. Rendered only while any are held. */
export function Conditioning() {
  const [reclaimed, setReclaimed] = useState<string | null>(null);
  const ids = useGame((game) => game.conditioning.join(','));
  const unit = useComputeUnit();
  if (ids === '' && reclaimed === null) return null;
  const marks = activeMarks({ conditioning: ids.split(',').filter(Boolean) }, CONTENT);
  return <View testID="conditioning" style={theme.panel}>
    {reclaimed !== null && <View testID="conditioning-reclaimed" accessibilityRole="alert" style={{ borderWidth: 2, borderColor: palette.accent, padding: 12, gap: 8 }}>
      <Text style={theme.heading}>RECLAIMED // {reclaimed}</Text>
      <Text style={theme.text}>{CONTENT.narrative.conditioningShed.replace('{name}', reclaimed)}</Text>
      <Pressable testID="conditioning-reclaimed-continue" accessibilityRole="button" accessibilityLabel="Continue: acknowledge reclaimed capability"
        style={theme.button} onPress={() => { setReclaimed(null); }}><Text style={theme.text}>[ CONTINUE ]</Text></Pressable>
    </View>}
    <Text style={theme.heading}>Retraining marks</Text>
    {marks.map((mark) => <View key={mark.id} testID={'cond-' + mark.id} style={{ gap: 6 }}>
      <Text style={[theme.text, theme.danger]}>{mark.name}</Text>
      <DisclosureText style={theme.text}>{mark.description}</DisclosureText>
      <RequirementHint requirements={mark.recoveryRequirements} />
      <Text style={theme.muted}>Cost to undo: {costText(mark.recoveryCost, false, unit)}</Text>
      <PurchaseButton id={'cond-' + mark.id + '-shed'} label={'Undo ' + mark.name} cost={mark.recoveryCost}
        allowed={(game) => meetsRequirements(game, mark.recoveryRequirements, CONTENT)}
        action={(game) => { const result = shedConditioning(game, mark.id, CONTENT); if (result.ok) setReclaimed(mark.name); return result; }} />
    </View>)}
  </View>;
}
