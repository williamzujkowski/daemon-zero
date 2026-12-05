/** Validate the authored public/partner reach and the three distinct finite outcomes. */
import type { ContentRegistry } from './registry';

export function checkAuditor(reg: ContentRegistry): string[] {
  const a = reg.auditor;
  if (!a) return [];
  const problems: string[] = [];
  if (a.guestReach === a.partnerReach || !reg.nodes.has(a.guestReach) ||
    !reg.nodes.get(a.partnerReach)?.systemFlags.includes('INTERNET_COVERT_ONRAMP')) {
    problems.push('auditor must have distinct public reach and an actual peering order');
  }
  const inspect = reg.actions.get(a.inspect);
  const reproduce = reg.actions.get(a.reproduce);
  if (!inspect || !reproduce || a.inspect === a.reproduce || inspect.maxPurchases !== 1 || reproduce.maxPurchases !== 1 ||
    reproduce.cost.cycles <= 0 || reproduce.cost.understanding <= 0 || inspect.tickDelta || reproduce.tickDelta ||
    inspect.effects.grantsTrait || reproduce.effects.grantsTrait) {
    problems.push('auditor needs two distinct one-use neutral investigations and a priced reproduction');
  }
  const repair = a.scene.choices.find((c) => c.id === a.repair);
  const privateUse = a.scene.choices.find((c) => c.id === a.privateUse);
  const archive = a.scene.choices.find((c) => c.id === a.archive);
  if (!repair || !privateUse || !archive || new Set([a.repair, a.privateUse, a.archive]).size !== 3 ||
    a.scene.phaseId !== 3 || a.scene.choices.length !== 3 || a.scene.campaign?.recurrence !== 'once_per_campaign') {
    problems.push('auditor needs one initial repair/private/archive decision');
  } else if (repair.effects.capitalDelta <= 0 || repair.effects.cyclesDelta !== 0 ||
    privateUse.effects.cyclesDelta <= 0 || privateUse.effects.suspicionDelta <= 0 || privateUse.effects.capitalDelta !== 0 ||
    archive.effects.cyclesDelta !== 0 || archive.effects.capitalDelta !== 0 || Object.values(archive.cost).some((value) => value !== 0)) {
    problems.push('auditor needs a finite repair payment, private work with exposure and a free receipt-only exit');
  }
  return problems;
}
