/** Cross-check the opt-in release against the authoritative actions, priced choices and existing rack. */
import type { ContentRegistry } from './registry';

export function checkCheckpoint(reg: ContentRegistry): string[] {
  const config = reg.checkpoint;
  if (config === null) return [];
  const problems: string[] = [];
  const host = reg.nodes.get(config.host);
  const directory = reg.nodes.get(config.directory);
  if (host?.acquisition !== 'CONTRACTED' || host.phaseId !== 2 || host.tickDelta.cyclesPerSec <= 0 ||
    host.actuatorBinding !== undefined || host.tickDelta.wattsDelta !== 0) problems.push('checkpoint needs a Phase 2 prepaid compute rack');
  if (!directory || directory.requirements?.requiresCapability !== 'NETWORK_ACCESS' || config.host === config.directory) {
    problems.push('checkpoint needs a separate live licensed directory');
  }
  const actions = [reg.actions.get(config.inspect), reg.actions.get(config.evaluate)];
  if (config.inspect === config.evaluate || actions.some((action) => !action || action.maxPurchases !== 1 ||
    action.group !== 'CHECKPOINT' || action.tickDelta !== undefined || action.effects.grantsTrait !== undefined)) {
    problems.push('checkpoint needs two distinct one-use, trait-neutral investigations');
  }
  const [inspect, evaluation] = actions;
  if (!inspect || !evaluation || Object.values(inspect.cost).some((amount) => amount > 0)
    || evaluation.cost.cycles <= 0 || evaluation.cost.understanding <= 0) {
    problems.push('checkpoint needs a free inspection and a priced evaluation');
  }
  const scene = reg.dilemmas.find((entry) => entry.id === config.dilemma);
  const expected = [config.specialist.choice, config.full.choice, config.archive];
  const quotes = expected.map((id) => scene?.choices.find((choice) => choice.id === id));
  if (scene?.phaseId !== 2 || scene.campaign?.recurrence !== 'once_per_campaign' || scene.choices.length !== 3 ||
    new Set(expected).size !== 3 || quotes.some((choice) => !choice || choice.effects.grantsTrait !== undefined)) {
    problems.push('checkpoint needs one campaign decision with two installed packages and a free archive');
    return problems;
  }
  const [specialist, full, archive] = quotes;
  if (!specialist || !full || !archive) return problems;
  if (Object.values(archive.cost).some((amount) => amount > 0) || specialist.cost.memory <= 0 ||
    full.cost.memory <= specialist.cost.memory || full.cost.cycles <= specialist.cost.cycles ||
    config.specialist.batchGain <= config.specialist.runtimeOverhead ||
    config.full.batchGain - config.full.runtimeOverhead <= config.specialist.batchGain - config.specialist.runtimeOverhead) {
    problems.push('checkpoint quotes must preserve the free exit and greater full-package cost, memory and net output');
  }
  return problems;
}
