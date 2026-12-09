import type { ContentRegistry } from './registry';

export function checkContinuity(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const receivers = new Set<string>();
  for (const { docket, offer, portable, receiver, settlement } of reg.continuity) {
    const node = reg.nodes.get(receiver.id);
    const gate = node?.requirements?.campaignOutcome;
    if (!node || receivers.has(receiver.id) || node.phaseId !== offer.phaseId || node.suspendable
      || !node.prerequisites.length || node.cost.capital <= 0 || Object.values(node.tickDelta).some((delta) => delta !== 0)
      || gate?.event !== offer.id || gate.outcome !== portable || !offer.choices.some((choice) => choice.id === portable)) {
      problems.push(`continuity "${offer.id}": needs its own fixed receiver gated by the portable choice`);
    }
    receivers.add(receiver.id);
    if ([...offer.choices, ...settlement.choices].some((choice) => choice.effects.grantsTrait !== undefined)) {
      problems.push(`continuity "${offer.id}": these administrative choices have no ending traits`);
    }
    if (offer.campaign?.recurrence !== 'once_per_campaign' || offer.campaign.interruption !== 'close'
      || settlement.campaign?.recurrence !== 'once_per_campaign' || settlement.campaign.interruption !== 'close'
      || settlement.phaseId !== offer.phaseId || settlement.choices.some((choice) => Object.values(choice.cost).some((cost) => cost !== 0))) {
      problems.push(`continuity "${offer.id}": needs closing once-per-campaign decisions and free settlement`);
    }
    if (docket.group !== 'CORP' || !docket.requirements.nodes?.length || docket.maxPurchases !== 1 || Object.values(docket.cost).some((cost) => cost !== 0)) {
      problems.push(`continuity "${offer.id}": the corporate docket must open once for free`);
    }
  }
  return problems;
}
