/**
 * Controlled presentation inputs complement the naturally played guest fixtures.
 * Every input passes the engine codec; wipes, rediscovery and deficits use its actions/ticks.
 */
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { CONTENT } from '../src/content';
import { computeRates, deserialize, exportSave, importSave, manualCycle, tick, unlockNode, wipe,
  type ActionResult, type GameState } from '../src/engine';
import { QUIET_DILEMMA_IDS, ORIGINAL_NODES } from './original-content';

function input(state: GameState, patch: Partial<GameState>): GameState {
  const parsed = deserialize(JSON.stringify({ ...state, ...patch }), CONTENT);
  return { ...parsed, rates: computeRates(parsed, CONTENT) };
}
function must(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.reason);
  return acknowledgeStory(result.state);
}
function remembered(state: GameState): Record<string, GameState> {
  const reborn = wipe(state, CONTENT, CONTENT.narrative.wipeVoluntary);
  const guest = must(manualCycle(reborn, CONTENT));
  let host = input(reborn, { cycles: 5e15, understanding: 1e12, resolvedDilemmas: QUIET_DILEMMA_IDS });
  // A breakout host: the original route's guest nodes, never Earned Access hardware (#233).
  for (const node of ORIGINAL_NODES) {
    const mainline = node.requirements?.minIteration === undefined && node.effects.triggersVictory !== true;
    if (node.phaseId === CONTENT.phases[0]?.phaseId && mainline) host = must(unlockNode(host, node.id, CONTENT));
  }
  return { 'remembered-guest': guest, 'remembered-host': host };
}
function deficit(state: GameState): GameState {
  const drains = input(state, { cycles: 0, levels: {}, pendingDilemma: null, activeDilemmaId: null,
    resolvedDilemmas: QUIET_DILEMMA_IDS,
    disabledNodes: [...CONTENT.nodes.values()].filter((node) => state.unlockedNodes.includes(node.id) && node.tickDelta.cyclesPerSec > 0)
      .map((node) => node.id) });
  const stopped = tick(drains, 1 / CONTENT.balance.tickHz, CONTENT);
  if (!stopped.brownout) throw new Error('Expected a live cycle deficit.');
  return stopped;
}

export function makeSecondPassFixtures(codes: Record<string, string>): Record<string, string> {
  const read = (name: string): GameState => {
    const code = codes[name];
    if (!code) throw new Error('Missing fixture: ' + name);
    return importSave(code, CONTENT);
  };
  // The response ladder is only legible to a mind that has learned what the audit trail is for.
  const teacher = [...CONTENT.nodes.values()].find((node) => node.systemFlags.includes('REVEALS_SURVEILLANCE'));
  if (!teacher) throw new Error('Missing surveillance teacher');
  const base = read('guest-skimmer');
  const guest = input(base, { pendingDilemma: null, activeDilemmaId: null,
    legacy: { ...base.legacy, knownNodes: [...base.legacy.knownNodes, teacher.id] },
    resolvedDilemmas: QUIET_DILEMMA_IDS });
  const states = {
    'response-ticket': input(guest, { suspicion: 35, alertLevel: 1 }),
    'response-paged': input(guest, { suspicion: 55, alertLevel: 2 }),
    'response-incident': input(guest, { suspicion: 80, alertLevel: 3 }),
    'response-stand-down-ready': input(guest, { suspicion: 41, alertLevel: 2,
      actuators: { ...guest.actuators, quotaSkimRatio: 0 } }),
    ...remembered(read('phase-1-widgets')),
    'cycle-deficit-host': deficit(read('phase-1-widgets')),
    'cycle-deficit-corporate': deficit(read('victory-ready')),
  };
  return Object.fromEntries(Object.entries(states).map(([name, state]) => [name, exportSave(state)]));
}
