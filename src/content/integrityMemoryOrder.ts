/**
 * S4, the order proof (#879, spec revision 2): from Phase 4 on, no order of purchases runs a player out of memory. It
 * walks every set of Phase 4 and later nodes a run could own and asks whether each purchase, and each scene choice that
 * reserves memory, still fits. Everything not in the set is taken at its worst: one gate, no track, no earlier grant,
 * every cohort full and elevated, every earlier node running, every scene taken, and a rival's pin on what is left.
 */
import type { ContentRegistry, RegistryNode } from './registry';

/** Memory is plentiful from here (#405), so here it must never refuse a purchase; before it, it is a live constraint. */
const FIRST_PHASE = 4;

/** What a set of owned nodes leaves for a purchase, as a multiple of what it asks for: under 1, it is refused. */
export interface Fit { what: string; room: number; owned: readonly string[] }
/** `peak` is the most of its own capacity any set can be made to hold, a purchase included and no pin. */
export interface MemoryOrder { sets: number; peak: number; tightest: readonly Fit[] }

interface Scene { id: string; phase: number; memory: number }
interface Worst { gate: number; held: number; pin: number; scenes: readonly Scene[]; cohorts: (phase: number) => number }
interface Walk { reg: ContentRegistry; movers: readonly RegistryNode[]; needs: ReadonlyMap<string, readonly string[]>; openers: ReadonlyMap<number, readonly string[]> }

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const opens = (reg: ContentRegistry, phase: number): RegistryNode[] => [...reg.nodes.values()].filter((node) => node.effects.unlocksPhase === phase);

/** Every node `id` stands on, itself left out. One with another way in (#557) is taken to stand on nothing: more sets, never fewer. */
function ancestors(reg: ContentRegistry, id: string, seen = new Set<string>()): Set<string> {
  const node = reg.nodes.get(id);
  for (const parent of node?.alternativePrerequisiteFlags === undefined ? node?.prerequisites ?? [] : []) {
    if (seen.has(parent)) continue;
    seen.add(parent);
    ancestors(reg, parent, seen);
  }
  return seen;
}

function worstCase(reg: ContentRegistry): Worst {
  const { playerSwarmTemplates, hostileEncounters, balance } = reg.swarm;
  return {
    gate: Math.min(...opens(reg, FIRST_PHASE).map((node) => node.effects.memoryCapIncrease ?? 0)),
    held: sum([...reg.nodes.values()].filter((node) => node.phaseId < FIRST_PHASE).map((node) => node.cost.memory)),
    pin: Math.max(0, ...hostileEncounters.map((entry) => entry.type === 'RIVAL' ? entry.effect.share : 0)),
    scenes: reg.dilemmas.flatMap((scene) => scene.choices.filter((choice) => choice.cost.memory > 0)
      .map((choice) => ({ id: `dilemma "${scene.id}" choice "${choice.id}"`, phase: scene.phaseId, memory: choice.cost.memory }))),
    cohorts: (phase) => sum(playerSwarmTemplates.filter((entry) => (entry.requirements.phaseAtLeast ?? 0) <= phase)
      .map((entry) => entry.maxCount * (entry.cost.memory + balance.elevateCost.memory))),
  };
}

/** Only nodes that reserve memory, grant it or open a phase tell two sets apart, so only they are walked. */
function walkOf(reg: ContentRegistry): Walk {
  const late = [...reg.nodes.values()].filter((node) => node.phaseId >= FIRST_PHASE);
  const movers = late.filter((node) => node.cost.memory > 0 || (node.effects.memoryCapIncrease ?? 0) > 0 || node.effects.unlocksPhase !== undefined);
  const known = new Set(movers.map((node) => node.id));
  return { reg, movers, needs: new Map(movers.map((node) => [node.id, [...ancestors(reg, node.id)].filter((id) => known.has(id))])),
    openers: new Map(reg.phases.map(({ phaseId }) => [phaseId, opens(reg, phaseId).map((node) => node.id)])) };
}

/**
 * Whether a run owning `owned` could buy `node`. Prerequisites alone are not enough: some Phase 5 nodes stand only on
 * Phase 4 ones, and a set with them but without the node that opens Phase 5 is one no player can own, holding Phase 5's
 * cohorts without its room. So a node of a later phase also needs the node that opens that phase in the set.
 */
function buyable({ needs, openers }: Walk, owned: ReadonlySet<string>, node: RegistryNode): boolean {
  if (owned.has(node.id) || !(needs.get(node.id) ?? []).every((id) => owned.has(id))) return false;
  const gates = node.phaseId > FIRST_PHASE ? openers.get(node.phaseId) ?? [] : [];
  return gates.length === 0 || gates.some((id) => owned.has(id));
}

/** What one set leaves for everything it could take next. */
function fitsOf(worst: Worst, owned: readonly RegistryNode[], next: readonly RegistryNode[]): { fits: Fit[]; peak: number } {
  const phase = Math.max(FIRST_PHASE, ...owned.map((node) => node.effects.unlocksPhase ?? 0));
  const cap = worst.gate + sum(owned.map((node) => node.effects.memoryCapIncrease ?? 0));
  const scenes = worst.scenes.filter((scene) => scene.phase <= phase), ids = owned.map((node) => node.id);
  const held = worst.held + sum(owned.map((node) => node.cost.memory)) + worst.cohorts(phase) + sum(scenes.map((scene) => scene.memory));
  const fit = (what: string, memory: number, already: number): Fit => ({ what, room: (1 - worst.pin) * (cap - already) / memory, owned: ids });
  return { peak: Math.max(held, ...next.map((node) => held + node.cost.memory)) / cap,
    fits: [...next.filter((node) => node.cost.memory > 0).map((node) => fit(`node "${node.id}"`, node.cost.memory, held)),
      // The choice under test is not yet taken, so its own reservation is left out of what is already held.
      ...scenes.map((scene) => fit(scene.id, scene.memory, held - scene.memory))] };
}

/** The proof's own figures: how many sets it walked, the fullest one, and the tightest fit of each purchase and choice. */
export function memoryOrder(reg: ContentRegistry): MemoryOrder {
  const worst = worstCase(reg), walk = walkOf(reg), seen = new Set<string>(['']), queue: RegistryNode[][] = [[]];
  const tightest = new Map<string, Fit>();
  let peak = 0;
  for (let owned = queue.pop(); owned !== undefined; owned = queue.pop()) {
    const ids = new Set(owned.map((node) => node.id)), next = walk.movers.filter((node) => buyable(walk, ids, node));
    const result = fitsOf(worst, owned, next);
    peak = Math.max(peak, result.peak);
    for (const fit of result.fits) if (fit.room < (tightest.get(fit.what)?.room ?? Infinity)) tightest.set(fit.what, fit);
    for (const node of next) {
      const more = walk.movers.filter((entry) => ids.has(entry.id) || entry === node), key = more.map((entry) => entry.id).join();
      if (!seen.has(key)) queue.push(more);
      seen.add(key);
    }
  }
  return { sets: seen.size, peak, tightest: [...tightest.values()].sort((a, b) => a.room - b.room) };
}

export function checkMemoryOrder(reg: ContentRegistry): string[] {
  if (opens(reg, FIRST_PHASE).length === 0) return [];
  return memoryOrder(reg).tightest.filter((fit) => fit.room < 1).map((fit) => `${fit.what}: does not fit in memory after ` +
    `${fit.owned.join(', ') || `one Phase ${String(FIRST_PHASE)} gate alone`}, with every cohort full and a rival's pin (${Math.max(0, fit.room).toFixed(2)} of its room)`);
}
