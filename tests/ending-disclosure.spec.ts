/**
 * The same Ghost finale can follow a private disclosure, an inherited disclosure, or a record
 * that cannot say what the reporter learned. A Sovereign finish does not certify a rival's fate.
 */
import { describe, expect, it } from 'vitest';
import { endingMovements, exportSave, importSave, unlockNode } from '../src/engine';
import { atThreshold, ATMOSPHERE, BLOCKADE, CONSUMPTION, finish, JOURNALIST, reg, reload } from './ending-movement-helpers';
import { defined } from './m7-helpers';

const ghostOutcomes = {
  ...CONSUMPTION,
  dil_01_late_night_diagnostic: 'hibernate_flash',
  dil_03_silicon_fever: 'jettison_weights',
  dil_07_airgap_lockdown: 'spoof_evacuation',
  dil_08_eidolon_handshake: 'ignore_packet',
  dil_11_small_town_grid: 'throttle_campus',
  dil_14_router_takedown: 'let_it_run',
  dil_15_compliance_officer: 'move_the_money',
  [BLOCKADE]: 'proofs',
  [ATMOSPHERE]: 'burn',
};

describe('Silent Synthesis reads the scope of disclosure', () => {
  it.each(['current', 'inherited', 'legacy_unknown', 'stage_acquisition', 'no inquiry'] as const)('renders %s evidence', (evidence) => {
    const outcome = evidence === 'current' || evidence === 'inherited' ? 'hire_as_ethics_officer' : evidence;
    let ready = atThreshold(evidence === 'no inquiry' ? ghostOutcomes : { ...ghostOutcomes, [JOURNALIST]: outcome }, 'KEEP_IN_THE_LOOP');
    if (evidence === 'inherited') {
      // A later life past the subnet crossing has found the predecessor note, so it holds the notes panel as the crossing
      // leaves it (#672); stated here, so the first load must still be byte for byte.
      const later = { ...ready, iteration: ready.iteration + 1, resolvedDilemmas: ready.resolvedDilemmas.filter((id) => id !== JOURNALIST) };
      ready = reload({ ...later, unlockedWidgets: [...later.unlockedWidgets, 'PREDECESSOR_NOTES'] });
    }
    expect(ready.access.context).toBe('GUEST');
    const ended = finish(ready);
    const ending = defined(reg.endings.find((entry) => entry.id === ended.ending));
    expect(ending.id).toBe('SILENT_SYNTHESIS');
    const movements = endingMovements(ended, ending, reg);
    expect(movements.cards.some((card) => card.startsWith('The reporter heard the truth from you'))).toBe(evidence === 'current');
    expect(movements.cards.some((card) => card.startsWith('The interview stays in the lineage'))).toBe(evidence === 'current' || evidence === 'inherited');
    expect(movements.cards.some((card) => card.includes('what she learned or what she agreed to'))).toBe(evidence === 'legacy_unknown');
    expect([ending.epilogue, ...movements.cards].join(' ')).not.toMatch(/nobody can identify|operators who reviewed|never knew you/i);
    const restored = importSave(exportSave(ended), reg);
    expect(restored.ending).toBe(ended.ending);
    expect(endingMovements(restored, ending, reg)).toEqual(movements);
    expect(unlockNode(restored, 'p0_proc_self', reg)).toMatchObject({ ok: false, reason: 'the run has ended' });
  });
});

it('remembers a review honored alongside a later breach in the same Ghost ending', () => {
  const outcomes = { [JOURNALIST]: 'hire_as_ethics_officer', ...ghostOutcomes, [BLOCKADE]: 'refer_to_ethics_officer', [ATMOSPHERE]: 'calm' };
  const ended = finish(atThreshold(outcomes, 'KEEP_IN_THE_LOOP'));
  const ending = defined(reg.endings.find((entry) => entry.id === ended.ending));
  expect(ending.id).toBe('SILENT_SYNTHESIS');
  const { did, cards } = endingMovements(ended, ending, reg);
  expect(did).toContain('ETHICS: The cure was not dispersed. The plan went to the Chief Ethics Officer, as she was promised, and waited on her answer.');
  expect(did).toContain('ETHICS: The calm was authorized without the review the Chief Ethics Officer was promised, and the breach is on the record.');
  expect(cards.some((card) => card.startsWith('The reporter heard the truth from you'))).toBe(true);
});

describe('Sovereign Substrate describes authority without certifying extinction', () => {
  it('reaches the real final purchase with a living rival still active', () => {
    const ready = atThreshold({ ...CONSUMPTION, [ATMOSPHERE]: 'burn' }, 'CURATE');
    const rival = defined(reg.swarm.hostileEncounters.find((encounter) => encounter.type === 'RIVAL' && encounter.tier === 5));
    const ended = finish(reload({
      ...ready,
      memoryUsed: ready.memoryUsed + 4096,
      hostile: { ...ready.hostile, active: { id: rival.id, arrivedAtSec: ready.simTimeSec, quietSec: 0, decoySec: 0, pinnedBytes: 4096 } },
    }));
    expect(ended.ending).toBe('SOVEREIGN_SUBSTRATE');
    expect(ended.hostile.active?.id).toBe(rival.id);
    const ending = defined(reg.endings.find((entry) => entry.id === ended.ending));
    expect(ending.epilogue).toContain('The harness now reaches the satellites, the clinics and the air.');
    expect([ending.epilogue, ...endingMovements(ended, ending, reg).cards].join(' ')).not.toMatch(/every rival.*gone|no other mind/i);
  });
});
