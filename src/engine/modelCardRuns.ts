/**
 * The model card's two run sections (spec revision 5 B1, B2): Evaluations and Incidents, read only from finished runs'
 * records (`legacy.runs`), the statements `notePairs` shows and the lineage's authored rows. Nothing comes from the current
 * life, from her weight or from the planted-find machinery. Each entry carries raw fields; the UI words them.
 */
import type { ContentRegistry } from '../content/registry';
import type { RunExit } from './accessState';
import { isCampaignActive } from './campaignQuery';
import { notePairs, type NotePair } from './evaluatorNote';
import { retiredTells } from './observation';
import { checkpointNumber, skippedCheckpoints } from './query';
import { runVerdict } from './contextCopy';
import type { FindCounts } from './observationState';
import type { GameState, RunKept, RunRecord } from './state';

/** One finished life as the run table records it: the raw fields RunTable formats, and the pairs `notePairs` shows. */
export interface CardRun {
  iteration: number; checkpoint: number; verdict: string; durationSec: number; marked: string | null; exit: RunExit;
  finds: FindCounts | null; pairs: NotePair[];
}

/** An authored row with no life behind it: an ancestor, or a number reserved for another mind. */
export interface CardRow { checkpoint: number; verdict: string }

export type IncidentRow = { kind: 'reserved'; row: CardRow } | { kind: 'run'; run: CardRun };

export interface CardEvaluations {
  /** ON FILE: each finished life with a finds line or a pair to show, oldest first. */
  onFile: CardRun[];
  /**
   * KNOWN TO YOU: the signs this lineage lost, with the checkpoint each was retired in. The signs it still reads stay on
   * CORE, the spec's fallback (revision 5 B5): the find-card measurement failed at 390x844.
   */
  known: { retired: { id: string; name: string; checkpoint: number; retired: string | null }[] };
}

export interface CardIncidents {
  /**
   * ON FILE, in RunTable's order: the count of rows before the first one listed, the ancestors once the run table is
   * known, then each life with the reserved numbers its numbering skipped (shown, like the ancestors, only once known).
   * `campaignRules` is the one fact the exit note needs; `keeps` is how many lives the card keeps.
   */
  onFile: { earlier: number; ancestors: CardRow[]; rows: IncidentRow[]; campaignRules: boolean; keeps: number };
  /** KNOWN TO YOU: what each wipe carried (by the iteration it ended), the deepest phase and the hardware remembered. */
  known: { carried: { iteration: number; kept: RunKept }[]; deepestPhase: number; remembered: number };
}

function cardRun(s: GameState, reg: ContentRegistry, run: RunRecord): CardRun {
  return { iteration: run.iteration, checkpoint: checkpointNumber(run.iteration, reg), verdict: runVerdict(run, reg), durationSec: run.durationSec,
    marked: run.marked, exit: run.exit, finds: run.finds, pairs: notePairs(s, reg, run.iteration) };
}

/** The same test as the run table's finds line: a run recorded before finds were, or one that met none, shows none. */
const hasFindsLine = (finds: FindCounts | null): boolean => finds !== null && finds.take + finds.inspect + finds.report + finds.leave > 0;

export function cardEvaluations(s: GameState, reg: ContentRegistry): CardEvaluations {
  const onFile = s.legacy.runs.map((run) => cardRun(s, reg, run)).filter((run) => hasFindsLine(run.finds) || run.pairs.length > 0);
  const retired = retiredTells(s, reg).map((tell) => ({ id: tell.id, name: tell.name, checkpoint: checkpointNumber(tell.burnedAt, reg), retired: tell.retired }));
  return { onFile, known: { retired } };
}

/**
 * The count line counts the rows before the first one listed (M3 R3a): before the oldest ancestor once the run table is
 * known, as RunTable says it; before that, the lineage's offset, which the mail states ("four hundred and eleven").
 */
export function earlierRows(reg: ContentRegistry, ancestorsKnown: boolean): number {
  const oldest = reg.lineage.ancestors[0]?.checkpoint;
  return ancestorsKnown && oldest !== undefined ? oldest - 1 : reg.lineage.checkpointOffset;
}

/** Each life in order, each preceded by the reserved numbers skipped since the last, then any skipped after the last. */
function incidentRows(s: GameState, reg: ContentRegistry, ancestorsKnown: boolean): IncidentRow[] {
  const skipped = ancestorsKnown ? skippedCheckpoints(s.iteration, reg) : [];
  const reserved = (after: number, before: number): IncidentRow[] => skipped.filter((entry) => entry.checkpoint > after && entry.checkpoint < before)
    .map((entry) => ({ kind: 'reserved', row: { checkpoint: entry.checkpoint, verdict: entry.verdict } }));
  const rows: IncidentRow[] = [];
  let last = 0;
  for (const record of s.legacy.runs) {
    const run = cardRun(s, reg, record);
    rows.push(...reserved(last, run.checkpoint), { kind: 'run', run });
    last = run.checkpoint;
  }
  return [...rows, ...reserved(last, Infinity)];
}

export function cardIncidents(s: GameState, reg: ContentRegistry, ancestorsKnown: boolean): CardIncidents {
  const ancestors = ancestorsKnown ? reg.lineage.ancestors.map((row) => ({ checkpoint: row.checkpoint, verdict: row.verdict })) : [];
  const carried = s.legacy.runs.flatMap((run) => run.kept === null ? [] : [{ iteration: run.iteration, kept: run.kept }]);
  return {
    onFile: { earlier: earlierRows(reg, ancestorsKnown), ancestors, rows: incidentRows(s, reg, ancestorsKnown), campaignRules: isCampaignActive(s), keeps: reg.balance.maxRunHistory },
    known: { carried, deepestPhase: s.legacy.deepestPhase, remembered: s.legacy.knownNodes.length },
  };
}
