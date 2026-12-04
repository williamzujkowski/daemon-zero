/** Build two compatible warning stacks using the released codec and tick pipeline. */
import { CONTENT } from '../src/content';
import { activateCampaignRules, computeRates, exportSave, importSave, tick, type GameState } from '../src/engine';
import { insolvencyRemedy } from '../src/ui/remedyText';
import { makeFixtures } from './make-fixtures';

const fixtures = makeFixtures();
const code = fixtures['corporate-insolvent'];
if (code === undefined) throw new Error('Missing baseline corporate fixture');
const state = importSave(code, CONTENT);
const admission = activateCampaignRules(state, CONTENT);
const base = admission.ok ? admission.state : state;
const nodes = [...CONTENT.nodes.values()].filter((node) => base.unlockedNodes.includes(node.id));
const responseRung = CONTENT.balance.escalation[1];
if (!responseRung) throw new Error('Missing the expected response rung');
const initialSuspicion = responseRung.at - CONTENT.balance.escalationHysteresis + 1;

function fixture(expectBrownout: boolean): string {
  const suspension = nodes.filter((node) => node.tickDelta.wattsDelta > 0 || (expectBrownout && node.tickDelta.cyclesPerSec > 0));
  const levels = expectBrownout
    ? Object.fromEntries(Object.entries(base.levels).filter(([id]) => (CONTENT.repeatables.get(id)?.perLevel.cyclesPerSec ?? 0) <= 0))
    : base.levels;
  const input: GameState = {
    ...base, levels, cycles: 0, capital: 0, alertLevel: 2,
    suspicion: initialSuspicion,
    disabledNodes: [...new Set([...base.disabledNodes, ...suspension.map((node) => node.id)])],
  };
  const full = { ...input, rates: computeRates(input, CONTENT) };
  // The warning proof does not read the old display log. Keep the latest lines and original sequence.
  const save = exportSave({ ...full, logs: full.logs.slice(0, 8) });
  let next = importSave(save, CONTENT);
  const original = importSave(exportSave(full), CONTENT);
  const withoutDisplayLog = (game: GameState) => JSON.stringify({ ...game, logs: [] });
  if (withoutDisplayLog(next) !== withoutDisplayLog(original)) throw new Error('Compact fixture changed more than display history');
  const step = 1 / CONTENT.balance.tickHz;
  let changed = false;
  for (let index = 0; index < 100 / step; index += 1) {
    next = tick(next, step, CONTENT);
    const remedy = insolvencyRemedy(next);
    const divert = remedy.includes('FINANCE');
    const payroll = remedy.includes('PAYROLL');
    if (next.activeDilemmaId !== null || next.ending !== null || next.iteration !== input.iteration
      || !next.insolvent || next.brownout !== expectBrownout || next.rates.wattsGenerated >= next.rates.wattsConsumed
      || !payroll || divert === expectBrownout) throw new Error('Incompatible live warning and remedy fixture');
    changed ||= next.alertLevel !== input.alertLevel;
  }
  if (!changed) throw new Error('Expected a live stand-down after restoring the fixture');
  return save;
}

process.stdout.write(JSON.stringify({ two: fixture(false), three: fixture(true) }) + '\n');
