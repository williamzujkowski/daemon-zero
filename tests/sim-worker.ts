/**
 * Plays one named full campaign (tests/sim-worker-scenarios.ts) in a worker thread and posts its result (#548). The
 * worker is a separate V8 isolate, outside the test worker's coverage session, so the run goes at plain speed.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { SIM_SCENARIOS, type SimScenario } from './sim-worker-scenarios';

const { scenario, input } = workerData as { scenario: SimScenario; input: unknown[] };
// Each scenario's arguments are checked where playInWorker is called (ScenarioInput); here they are only passed on.
parentPort?.postMessage((SIM_SCENARIOS[scenario] as (...args: unknown[]) => unknown)(...input));
