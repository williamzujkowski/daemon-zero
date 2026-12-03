/** Emit a current-source save and engine-selected ending for the optional native journey. */
import { CONTENT } from '../src/content';
import { activateCampaignRules, importSave, unlockNode } from '../src/engine';
import { makeFixtures } from './make-fixtures';

const code = makeFixtures()['transcendence-ready'];
if (code === undefined) throw new Error('Missing the native-ready Phase 5 fixture');
const save = importSave(code, CONTENT);
const admission = activateCampaignRules(save, CONTENT);
const state = admission.ok ? admission.state : save;
const protocol = 'p5_transcendence_singularity';
if (state.currentPhase !== 5 || state.ending !== null || state.unlockedNodes.includes(protocol)) {
  throw new Error('Expected Phase 5 before the irreversible victory purchase');
}
const purchase = unlockNode(state, protocol, CONTENT);
if (!purchase.ok) throw new Error(purchase.reason);
const title = CONTENT.endings.find((ending) => ending.id === purchase.state.ending)?.title;
if (title === undefined) throw new Error('The real protocol purchase did not produce a recognized ending');
process.stdout.write(JSON.stringify({ code, title }) + '\n');
