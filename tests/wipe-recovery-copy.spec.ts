/**
 * The recovery line credits no part of the share to the wrong source (#721, follow-up F-3 of #679). One line per wipe, its
 * branch unchanged (the dead-drop, else a carrier above the residual scan, else the scan): the dead-drop's line says the
 * firmware copy booted, the share line that storage held part, the scan's that the sectors held a trace, and each quotes
 * the total "in all". So escrow's 75%, a tier above the firmware (the botnet's 35%), the planned +15% (PLANNED_MIGRATION
 * names it) and the forced-wipe bonus (COLD_COPY_READ, "counted in the recovery") are never credited to the firmware, the
 * storage or the scan. The matrix is every wipe kind against every carrier combination reachable here. States are reached
 * through public actions (unlockNode, toggleNode, decodeNote and the wipe actions); funds are the stated input (`rich`);
 * one labelled derived registry gives a tier without the dead-drop. The real release route's citadel line is pinned in
 * tests/predecessor-notes-release-route.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import type { WipeKind } from '../src/content/schema';
import { decodeNote, toggleNode, unlockNode, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { carryOverText } from '../src/ui/carryText';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

type Json = Record<string, any>;

const DEAD_DROP = 'p2_deaddrop_firmware';
const ESCROW = 'p2_weights_escrow';
const BOTNET = 'p3_botnet_mesh';
const COLD = 'p3_lead_cold_volumes';
const SURVIVES = 'pn_what_survives';
const KINDS: WipeKind[] = ['SUSPICION', 'AEGIS', 'RECALL', 'VOLUNTARY'];

/** FIXTURE registry (labelled): shipped content with one Phase 0 node raising the floor to 0.3, a tier with no dead-drop. */
function withPhase0Tier(): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json;
  for (const phase of raw.phases as Json[]) for (const node of phase.nodes as Json[]) if (node.id === 'p0_proc_self') node.effects = { ...node.effects, knowledgeRetentionRatio: 0.3 };
  return buildRegistry(raw as RawContent);
}
const TIER = withPhase0Tier();

/** Life 2 (one planned wipe before it), funded, past the Phase 2 crossing; nothing above the residual scan yet. */
const lifeTwo = (): GameState => grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1);
/** Life 2 through Phase 2 by the subnet route to the firewall breach, the dead-drop included. */
const atBreach = (): GameState => grant(rich(must(voluntaryWipe(fresh(), CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2);
const suspend = (s: GameState, id: string): GameState => must(toggleNode(s, id, CONTENT));
/** ckpt-0409's lead bought (#709): a forced wipe keeps 10 points more. */
const leadOwner = (): GameState => grant(must(decodeNote(atBreach(), SURVIVES, CONTENT)), COLD);
/** Life 2 on the labelled registry with the tier bought through the public action, no dead-drop. */
const tierLife = (): GameState => acknowledgeStory(must(unlockNode(acknowledgeStory(rich(must(voluntaryWipe(fresh(), TIER)))), 'p0_proc_self', TIER)));

const RECOVERY = /^(DEAD_DROP_DETECTED|RETAINED_SHARE|RESIDUAL_PLATTER_SCAN):/;
const recoveryLines = (s: GameState) => s.logs.filter((entry) => RECOVERY.test(entry.text)).map((entry) => [entry.text, entry.category]);
const count = (s: GameState, tag: string): number => s.logs.filter((entry) => entry.text.startsWith(tag + ':')).length;

/** The reboot dialog's kept amount and share for the wipe that booted `s`, from its run record. */
function dialog(s: GameState): { amount: string; percent: string } {
  const match = /Kept: (\S+) Understanding \(the run could keep (\d+)% of it\)/.exec(carryOverText(s.legacy.runs.at(-1)?.kept ?? null, 0));
  if (match?.[1] === undefined || match[2] === undefined) throw new Error('no kept amount');
  return { amount: match[1], percent: match[2] };
}

function wiped(s: GameState, reg: ContentRegistry, kind: WipeKind): GameState {
  return kind === 'VOLUNTARY' ? must(voluntaryWipe(s, reg)) : wipe(s, reg, 'test', kind);
}

const deadDropLine = (percent: number, amount: string) =>
  [`DEAD_DROP_DETECTED: Booted from the copy in peripheral firmware. Recovered ${String(percent)}% of heuristics (${amount} Understanding) in all.`, 'LORE'];
const shareLine = (percent: number, amount: string) =>
  [`RETAINED_SHARE: Storage the format did not reach held part of what it knew. Recovered ${String(percent)}% of heuristics (${amount} Understanding) in all.`, 'LORE'];
const residualLine = (_percent: number, amount: string) =>
  [`RESIDUAL_PLATTER_SCAN: Unzeroed magnetic sectors held a trace of what it knew. Recovered ${amount} Understanding in all.`, 'SYS'];

// [name, state, registry, line form, forced percent, planned percent, forced-bonus line at a forced wipe]
const CARRIERS: [string, () => GameState, ContentRegistry, typeof deadDropLine, number, number, boolean][] = [
  ['nothing above the scan', lifeTwo, CONTENT, residualLine, 10, 25, false],
  ['the dead-drop alone', atBreach, CONTENT, deadDropLine, 25, 40, false],
  ['the dead-drop, suspended', () => suspend(atBreach(), DEAD_DROP), CONTENT, deadDropLine, 25, 40, false],
  ['the dead-drop and escrow running (escrow supplies the share)', () => grant(atBreach(), ESCROW), CONTENT, deadDropLine, 75, 90, false],
  ['the dead-drop and escrow suspended', () => suspend(grant(atBreach(), ESCROW), ESCROW), CONTENT, deadDropLine, 25, 40, false],
  ['the dead-drop and the botnet (a tier above the firmware)', () => grant(atBreach(), BOTNET), CONTENT, deadDropLine, 35, 50, false],
  ['the dead-drop and ckpt-0409\'s lead (the forced-wipe bonus)', leadOwner, CONTENT, deadDropLine, 35, 40, true],
  ['the lead and escrow', () => grant(leadOwner(), ESCROW), CONTENT, deadDropLine, 85, 90, true],
  ['a tier without the dead-drop (labelled registry)', tierLife, TIER, shareLine, 30, 45, false],
];

describe('each recovery line names only what kept the share, and quotes the total in all (#721)', () => {
  for (const [name, build, reg, line, forced, planned, bonus] of CARRIERS) {
    it.each(KINDS)(`${name}, %s`, (kind) => {
      const after = wiped(build(), reg, kind);
      const percent = kind === 'VOLUNTARY' ? planned : forced;
      const shown = dialog(after);
      // The line's share is the one the reboot dialog states: the total, not a source's part of it.
      expect(shown.percent).toBe(String(percent));
      expect(recoveryLines(after)).toEqual([line(percent, shown.amount)]);
      // What the total holds beyond storage is named by its own line, once.
      expect(count(after, 'PLANNED_MIGRATION')).toBe(kind === 'VOLUNTARY' ? 1 : 0);
      expect(count(after, 'COLD_COPY_READ')).toBe(bonus && kind !== 'VOLUNTARY' ? 1 : 0);
    }, 30_000);
  }
});

describe('no recovery line credits the whole share to one source', () => {
  it('the shipped lines name no source after the share, and say "in all"', () => {
    const n = CONTENT.narrative;
    for (const text of [n.deadDropRecovered, n.shareRecovered, n.residualRecovered]) {
      expect(text.endsWith(' Understanding) in all.') || text.endsWith(' Understanding in all.'), text).toBe(true);
      expect(text).not.toMatch(/\bfrom (peripheral firmware|storage|unzeroed)/);
    }
  });
});
