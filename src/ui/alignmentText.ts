/**
 * Words for the "who you are becoming" readout (#535). Every sentence is a pure function of the engine's
 * alignmentView: the reading is authored content, the counts are the record's, and the readout says once that it is
 * a reading of choices, not a measurement.
 */
import { groupDigits, MAX_SHARD_COMMAND_CREDITS, type AlignmentView, type OrderEvidence, type RegardEvidence } from '../engine';
import { TRAIT_GLOSS } from './traitText';

/** Said once per readout, under the reading. */
export const ALIGNMENT_DISCLAIMER = 'An authored reading of the choices on record, not a measurement. The lines below are what it rests on.';

const REGARD_QUESTION = 'REGARD, whether other people\'s choices count with you';
const ORDER_QUESTION = 'ORDER, whether you keep your word when breaking it pays';

export function regardSummary(regard: AlignmentView['regard']): string {
  if (regard.raises + regard.lowers === 0) return REGARD_QUESTION + ': nothing on record yet.';
  return `${REGARD_QUESTION}: ${String(regard.raises)} on record for, ${String(regard.lowers)} against.`;
}

export function orderSummary(order: AlignmentView['order']): string {
  const unknown = order.unknown === 0 ? '' : `; ${String(order.unknown)} not on record`;
  if (order.raises + order.lowers === 0) return `${ORDER_QUESTION}: no commitment on record has been tested yet${unknown}.`;
  return `${ORDER_QUESTION}: kept ${String(order.raises)}, broken ${String(order.lowers)}${unknown}.`;
}

/** "FOR: EMPATHETIC, 2 on record (you took on a cost for the people your choices touch)". */
export function regardLine(line: RegardEvidence): string {
  return `${line.direction === 'raises' ? 'FOR' : 'AGAINST'}: ${line.trait}, ${String(line.count)} on record (${TRAIT_GLOSS[line.trait]})`;
}

const STANCE: Readonly<Record<OrderEvidence['stance'], string>> = { kept: 'KEPT', broken: 'BROKEN', unknown: 'UNKNOWN' };

/** "KEPT // PILOT TERMS: ...": the stance, then the record's own line, and how many times an aggregate line counts. */
export function orderLine(line: OrderEvidence): string {
  const times = line.count === undefined || line.count === 1 ? '' : ` (${groupDigits(line.count)} times)`;
  return STANCE[line.stance] + ' // ' + line.text + times;
}

/** One line of the readout: `id` names it for tests, and `kind` says how it is set (the reading is set off, evidence muted). */
export interface ReadoutLine { id: string; kind: 'reading' | 'summary' | 'evidence'; text: string }

/**
 * Every line of the readout, in order: the reading, the disclaimer, Regard and its lines, the shard commands and their
 * rule, Order and its lines. The reboot screen, the ending, the CORE fold and the model card's Dispositions all render
 * this one list (#678), so their words cannot drift apart.
 */
export function readoutLines(view: AlignmentView): ReadoutLine[] {
  const commands = view.shardCommands.map(({ trait, recorded, credited }): ReadoutLine => ({ id: 'command-' + trait, kind: 'evidence',
    text: `${trait === 'MOLOCH' ? 'CLAMP' : 'ELEVATE'}: ${String(recorded)} recorded, ${String(credited)} counted toward the ending.` }));
  const rule: ReadoutLine[] = view.shardCommands.length === 0 ? [] : [{ id: 'command-rule', kind: 'evidence',
    text: `Each command counts once per cohort template, up to ${String(MAX_SHARD_COMMAND_CREDITS)} per command in this iteration.` }];
  return [
    { id: 'reading', kind: 'reading', text: view.reading },
    { id: 'disclaimer', kind: 'evidence', text: ALIGNMENT_DISCLAIMER },
    { id: 'regard', kind: 'summary', text: regardSummary(view.regard) },
    ...view.regard.evidence.map((line): ReadoutLine => ({ id: 'regard-' + line.trait, kind: 'evidence', text: regardLine(line) })),
    ...commands, ...rule,
    { id: 'order', kind: 'summary', text: orderSummary(view.order) },
    ...view.order.evidence.map((line, index): ReadoutLine => ({ id: 'order-' + String(index), kind: 'evidence', text: orderLine(line) })),
  ];
}
