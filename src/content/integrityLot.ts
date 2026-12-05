/** The optional order must be an externally packaged holding with one free exit. */
import type { ContentRegistry } from './registry';

export function checkLot(reg: ContentRegistry): string[] {
  const lot = reg.lot;
  if (!lot) return [];
  const problems: string[] = [];
  const holding = reg.nodes.get(lot.holding);
  if (!holding || holding.phaseId !== 4 || holding.uiGroup !== 'LOT' || !reg.nodes.has(lot.closedPackage) || !reg.nodes.has(lot.design)
    || !reg.repeatables.has(lot.normalBuy) || holding.tickDelta.wattsDelta >= 0 || holding.tickDelta.cyclesPerSec <= 0
    || Object.values(holding.cost).some((amount) => amount !== 0)) problems.push('lot requires one prepaid powered physical holding');
  const shared = lot.scene.choices.find((option) => option.id === lot.shared);
  const alternate = lot.scene.choices.find((option) => option.id === lot.independent);
  const exit = lot.scene.choices.find((option) => option.id === lot.withdraw);
  if (!shared || !alternate || !exit || new Set([lot.shared, lot.independent, lot.withdraw]).size !== 3
    || shared.cost.capital <= 0 || alternate.cost.capital <= shared.cost.capital || lot.sharedWait >= lot.independentWait
    || lot.holdEnd <= lot.holdStart || Object.values(exit.cost).some((amount) => amount !== 0)) {
    problems.push('lot terms require the free exit and two distinct priced release schedules');
  }
  return problems;
}
