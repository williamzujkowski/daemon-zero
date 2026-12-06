/** Verify that the optional reserve names an existing grid source, enforceable terms and free exits. */
import type { ContentRegistry } from './registry';

export function checkTransformer(reg: ContentRegistry): string[] {
  const t = reg.transformer;
  if (!t) return [];
  const provider = reg.repeatables.get(t.provider);
  const source = provider?.signature?.source;
  const pressure = reg.world.stateActors.flatMap((actor) => actor.pressures ?? []).find((entry) => entry.id === t.utilityPressure);
  const problems: string[] = [];
  if (!reg.nodes.has(t.filing) || !reg.repeatables.has(t.cages) || !provider || !source ||
    provider.perLevel.wattsDelta < t.reserveWatts || !reg.world.signature.sinks.some((sink) => sink.id === t.sink) ||
    pressure?.kind !== 'INTERCONNECT_DENIAL' || !pressure.sourceClasses.includes(source)) {
    problems.push('transformer reserve must use its named live grid and the utility’s existing procurement scope');
  }
  const terms = [t.interruptible, t.firm, t.decline].map((id) => t.scene.choices.find((choice) => choice.id === id));
  const responses = [t.honor, t.refuse, t.relinquish].map((id) => t.request.choices.find((choice) => choice.id === id));
  const [interruptible, firm, decline] = terms;
  if (t.scene.phaseId !== 4 || t.request.phaseId !== 4 || t.scene.id === t.request.id || !interruptible || !firm || !decline ||
    t.scene.choices.length !== 3 || t.request.choices.length !== 3 || new Set([t.honor, t.refuse, t.relinquish]).size !== 3 ||
    firm.cost.capital <= interruptible.cost.capital || interruptible.cost.capital <= 0 ||
    Object.values(decline.cost).some((amount) => amount > 0) ||
    responses.some((response) => !response || Object.values(response.cost).some((amount) => amount > 0))) {
    problems.push('transformer requires two distinct prices, one free decline and free enforceable answers');
  }
  return problems;
}
