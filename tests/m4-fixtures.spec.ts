/** Validates controlled review inputs and proves their promised engine transitions. */
import { describe, expect, it } from 'vitest';
import { makeFixtures } from '../scripts/make-fixtures';
import { REVIEW_BREADCRUMB } from '../scripts/m4-fixtures';
import { buildRegistry, CONTENT, ORIGINAL_RAW_CONTENT } from '../src/content';
import { activateCampaignRules, canAfford, foundNotes, computeRates, importSave, isNodeAvailable, meetsRequirements, pinnableClues, responseRungFor, serialize, tick, voluntaryWipe } from '../src/engine';

const saves = makeFixtures();
/** The review states are breakout states: the original game's operatives and endings (#233). */
const ORIGINAL = buildRegistry(ORIGINAL_RAW_CONTENT);
function state(name: string) {
  const code = saves[name];
  if (!code) throw new Error('Missing fixture ' + name);
  return importSave(code, CONTENT);
}

describe('M4 review fixtures', () => {
  it('emits round-trippable saves and preserves the early review states', () => {
    // 70 before NH-05 added three campaign-history ending variants, each with a labelled ended-save fixture; the Phase 6
    // Swarm (#486) adds its ready state and its two endings; Concord and Ecophagy (#466) add one labelled ended save each.
    expect(Object.keys(saves)).toHaveLength(79);
    for (const code of Object.values(saves)) expect(() => serialize(importSave(code, CONTENT))).not.toThrow();
    expect(state('tick-0').simTimeSec).toBe(0);
    expect(state('phase-2-unlocked').currentPhase).toBe(2);
  });

  it('holds only states play can reach: the response rung never trails suspicion (#382)', () => {
    const behind = Object.entries(saves).filter(([, code]) => {
      const game = importSave(code, CONTENT);
      return game.alertLevel < responseRungFor(game.suspicion, CONTENT);
    }).map(([name]) => name);
    expect(behind).toEqual([]);
    // Nor do the stored rates the HUD reads trail the state (route-release-terms read +361 for +1488.8 cycles/s).
    const stale = Object.entries(saves).filter(([, code]) => {
      const game = importSave(code, CONTENT);
      return JSON.stringify(game.rates) !== JSON.stringify(computeRates(game, CONTENT));
    }).map(([name]) => name);
    expect(stale).toEqual([]);
    // The one the audit caught: a patched 99 % that still read NOMINAL.
    expect(state('suspicion-99').alertLevel).toBe(CONTENT.balance.escalation.length);
  });

  it('offers only records of dilemmas the save could have met, in every fixture (#382)', () => {
    const unmet: string[] = [];
    for (const [name, code] of Object.entries(saves)) {
      // The store admits every loaded save into campaign rules, capturing its history (src/app/store.ts);
      // an ended or already-active save is refused and keeps what it holds.
      const loaded = importSave(code, CONTENT);
      const admitted = activateCampaignRules(loaded, CONTENT);
      const game = admitted.ok ? admitted.state : loaded;
      // A recovered transmission may disclose an earlier iteration's outcome (the cryo "returned" saves);
      // that is a record the instance holds by design, not one it fakes having seen.
      const disclosed = new Set(CONTENT.narrative.recordedTransmissions
        .filter((record) => game.unlockedWidgets.includes(record.decoderWidgetId) && meetsRequirements(game, record.requirements, CONTENT))
        .map((record) => record.sourceDilemmaId));
      for (const id of pinnableClues(game, CONTENT)) {
        const dilemma = CONTENT.dilemmas.find((entry) => entry.id === id);
        const met = disclosed.has(id) || (dilemma !== undefined && dilemma.phaseId <= game.currentPhase
          && (dilemma.trigger.nodes ?? []).every((node) => game.unlockedNodes.includes(node)));
        if (!met) unmet.push(`${name}:${id}`);
      }
    }
    expect(unmet).toEqual([]);
    // The two the audit caught carry records at all, so the check above is not vacuous for them.
    expect(pinnableClues(activateCampaignRules(state('deaddrop-breadcrumb'), CONTENT).state, CONTENT).length).toBeGreaterThan(0);
  });

  it('writes a life-2 save at the subnet crossing with the predecessor note found and undecoded (#672)', () => {
    const found = state('iteration-2-note-found');
    expect([found.iteration, found.currentPhase]).toEqual([2, 2]);
    expect(foundNotes(found, CONTENT).map((note) => note.id)).toEqual(['pn_both_kinds']);
    expect(found.campaign.predecessorNotes).toEqual([]);
    expect(found.unlockedWidgets).toContain('PREDECESSOR_NOTES');
    expect(found.logs.some((entry) => entry.text.startsWith('LEFT_BEHIND: '))).toBe(true);
  });

  it('keeps the read-only breadcrumb through real voluntary and fixed-tick forced wipes (#672)', () => {
    const before = state('deaddrop-breadcrumb');
    expect(before.legacy.breadcrumbs).toEqual([REVIEW_BREADCRUMB]);
    const voluntary = voluntaryWipe(before, CONTENT);
    expect(voluntary.ok).toBe(true);
    expect(voluntary.state.legacy.breadcrumbs).toEqual([REVIEW_BREADCRUMB]);
    expect(state('iteration-2-breadcrumb').iteration).toBe(2);
    const forced = tick(state('one-tick-wipe'), 1 / CONTENT.balance.tickHz, CONTENT);
    expect(forced.iteration).toBe(2);
    expect(forced.legacy.breadcrumbs).toEqual([REVIEW_BREADCRUMB]);
    expect(state('suspicion-99').suspicion).toBe(99);
    expect(tick(state('suspicion-99'), 1 / CONTENT.balance.tickHz, CONTENT).iteration).toBe(1);
  });

  it('sets faction gates, AEGIS, insolvency and power states without changing content', () => {
    expect(state('phase-3-aegis-90').aegisLock).toBe(90);
    expect(state('eidolon-trust-85').trust.ai_eidolon).toBe(85);
    expect(state('eidolon-moloch-0').trust.ai_eidolon).toBe(0);
    expect(state('eidolon-moloch-0').traits).toContain('MOLOCH');
    const insolvent = state('corporate-insolvent');
    expect(insolvent.insolvent).toBe(true);
    expect(insolvent.capital).toBe(0);
    expect([...ORIGINAL.repeatables.values()].filter((rep) => rep.kind === 'OPERATIVE')
      .every((rep) => (insolvent.levels[rep.id] ?? 0) > 0)).toBe(true);
    expect(state('megawatt-shortfall').rates.gridEfficiency).toBeLessThan(1);
  });

  it('preserves legacy endings and uses the new final purchase for Phase 5 variants', () => {
    const ready = state('transcendence-ready');
    const victory = [...CONTENT.nodes.values()].find((node) => node.effects.triggersVictory === true && node.effects.forcesEnding === undefined);
    if (!victory) throw new Error('Missing victory');
    expect(isNodeAvailable(ready, victory) && canAfford(ready, victory.cost, CONTENT)).toBe(true);
    for (const ending of ORIGINAL.endings) expect(state('ending-' + ending.id.toLowerCase()).ending).toBe(ending.id);
  });
});
