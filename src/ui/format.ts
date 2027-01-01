/**
 * Labels derived from validated prices and effects, without content-specific IDs.
 * Heat load is labelled separately from temperature change to match the engine; compute, memory, power and money are
 * in physical units through the engine's resourceUnits (docs/SCALE.md).
 */
import { exactCompactNumber } from './compactNumber';
import { APPROXIMATE, ceilSignificant3, compactAmount, deltaPart, groupDigits, longCount, pricePart, quantityPrice } from '../engine';
import { memoryExact, storageExact } from './units';
import { deliveredText, SOURCE_CLASS_LABEL } from './networkText';
import { radiatorCardNotes } from './radiatorText';
import type { ComputeUnit, Couplings } from '../engine';
import { CONTENT } from '../content';
import type { RegistryNode } from '../content/registry';
import type { Cost, TickDelta } from '../content/schema';

// Thousands separators, lossless (#108); one definition, shared with the engine's log text (src/engine/amount.ts).
export { groupDigits };

/**
 * Understanding has no unit to change. The engine's longCount decides whether it is long by the test every other part
 * uses (#652). A long one reads at its size, rounded up; any other is written in full, or abbreviated on a phone where
 * that stays exact and is shorter (#404).
 */
function understandingPrice(value: number, compact: boolean): string {
  if (longCount(value)) return APPROXIMATE + compactAmount(ceilSignificant3(value)) + ' understanding';
  return (compact ? exactCompactNumber(value) : groupDigits(value)) + ' understanding';
}

/**
 * Memory and storage name themselves (#879). On a phone a price that holds memory alone drops the word, which would
 * wrap the line; storage always has its word, so a bare byte figure is always RAM. The accessible name keeps it.
 */
function physicalPrice(key: Exclude<keyof Cost, 'understanding'>, cost: Cost, compact: boolean, unit: ComputeUnit): string {
  return compact && key === 'memory' && cost.storage === 0 ? quantityPrice('memory', cost.memory) : pricePart(key, cost[key], unit);
}

/**
 * A price as a card shows it, in physical units ("45 TFLOP · 256 MB RAM · $400M"). Each part is exact while its exact
 * figure is short, which every authored price is; a compounded price or a live shortfall with no short exact form
 * reads at its size, marked ("about 41 TFLOP", #652: the engine's pricePart). `compact` lets understanding, which has
 * no unit, abbreviate on a phone while it stays exact ("15M understanding", #404). `unit` names compute as the
 * current phase does: "1,400 cycles" in the guest (#526).
 */
export function costText(cost: Cost, compact = false, unit: ComputeUnit = 'FLOP'): string {
  return (Object.keys(cost) as (keyof Cost)[]).filter((key) => cost[key] !== 0)
    .map((key) => key === 'understanding' ? understandingPrice(cost[key], compact) : physicalPrice(key, cost, compact, unit))
    .join(' · ') || 'Free';
}

/** The commit separates debits and occupied capacity. Keep that meaning in the progression quote. */
export function progressionPriceText(cost: Cost, compact = false, unit: ComputeUnit = 'FLOP'): string {
  const spend = costText({ ...cost, memory: 0, storage: 0 }, compact, unit);
  const reserve = (['memory', 'storage'] as const).filter((key) => cost[key] > 0)
    .map((key) => pricePart(key, cost[key], unit)).join(' and ');
  return (spend === 'Free' ? 'No resources spent' : 'Spend ' + spend) + (reserve === '' ? '.' : '. Reserve ' + reserve + '.');
}

// Large authored amounts in K/M/B, small ones as authored: one definition, in the engine (#406 panel note).
export { amountFigure } from '../engine';

/** With `blind`, suspicion has no number yet: only whether the unreadable log gets busier or quieter. */
export function deltaText(delta: TickDelta, blind = false, unit: ComputeUnit = 'FLOP'): string {
  return (Object.keys(delta) as (keyof TickDelta)[]).filter((key) => delta[key] !== 0)
    .map((key) => blind && key === 'suspicionPerSec' ? (delta[key] > 0 ? 'more' : 'less') + ' audit log activity'
      : deltaPart(key, delta[key], unit)).join(' · ');
}

/**
 * Disclosure-safe utility summary for already-remembered nodes; never shown for unmapped hardware.
 * `unlockTrace` is the engine's probeTrace for the current iteration, so wipe hardening is included.
 */
export function nodeUtilityText(node: RegistryNode, surveillanceKnown: boolean, unlockTrace: number,
  by: Couplings = CONTENT.balance.networkCoupling, unit: ComputeUnit = 'FLOP'): string {
  const parts: string[] = [];
  const rate = deltaText(node.tickDelta, !surveillanceKnown, unit);
  // A discounted source states its raw rate as raw, and what arrives after availability and coupling (#484).
  const link = node.network === undefined ? '' : deliveredText(node.tickDelta.cyclesPerSec, node.network, by[node.network.sourceClass]);
  if (rate) parts.push('Rate: ' + rate + (link ? ' (' + link + ')' : ''));
  const { memoryCapIncrease, storageCapIncrease, raisesCoupling, knowledgeRetentionRatio, forcedWipeRetentionBonus, aegisScanReductionRatio, unlocksPhase } = node.effects;
  if (memoryCapIncrease !== undefined && memoryCapIncrease > 0) parts.push(`+${memoryExact(memoryCapIncrease)} RAM capacity`);
  if (storageCapIncrease !== undefined && storageCapIncrease > 0) parts.push(`+${storageExact(storageCapIncrease)} storage`);
  if (node.cost.storage > 0) parts.push(`holds ${storageExact(node.cost.storage)} of storage while it runs`);
  parts.push(...radiatorCardNotes(node.signature, node.tickDelta, false).map((note) => note.charAt(0).toUpperCase() + note.slice(1)));
  if (raisesCoupling !== undefined) {
    parts.push(`${SOURCE_CLASS_LABEL[raisesCoupling.sourceClass]} couple at ${String(Math.round(raisesCoupling.coupling * 100))}% while it runs`);
  }
  if (knowledgeRetentionRatio !== undefined && knowledgeRetentionRatio > 0) {
    parts.push(`${String(Math.round(knowledgeRetentionRatio * 100))}% understanding retention`);
  }
  // Added only at a forced wipe, never at a planned one (#705).
  if (forcedWipeRetentionBonus !== undefined) parts.push(`+${String(Math.round(forcedWipeRetentionBonus * 100))}% Understanding kept at a forced wipe`);
  if (aegisScanReductionRatio !== undefined && aegisScanReductionRatio > 0) {
    parts.push(`${String(Math.round(aegisScanReductionRatio * 100))}% AEGIS scan reduction`);
  }
  if (unlocksPhase !== undefined) parts.push(`Unlocks Phase ${String(unlocksPhase)}`);
  if (unlockTrace > 0) {
    parts.push(surveillanceKnown ? `+${String(unlockTrace)} suspicion on unlock` : 'Audit log trace on unlock');
  }
  // A monitored dial's noise is a trace at each press up, never a rate (#525).
  if (node.dialRaiseTrace !== undefined) {
    parts.push(surveillanceKnown ? `+${String(node.dialRaiseTrace)} suspicion each step its dial is raised` : 'Audit log trace each step its dial is raised');
  }
  const widgetTitle = node.unlocksUiComponent ? CONTENT.widgets.get(node.unlocksUiComponent)?.title : undefined;
  if (widgetTitle) parts.push(`Unlocks: ${widgetTitle}`);
  return parts.join(' · ');
}
