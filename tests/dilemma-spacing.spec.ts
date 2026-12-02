/** Spacing uses foreground time and never shortens the existing warning. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { deserialize, presentationToken, resolveDilemma, serialize, tick } from '../src/engine';
import { fresh, must } from './helpers';
import { defined } from './m7-helpers';

const first = defined(CONTENT.dilemmas.find((d) => d.id === 'dil_00_night_shift'));
const next = { ...defined(CONTENT.dilemmas.find((d) => d.id === 'dil_01_late_night_diagnostic')), trigger: {}, phaseId: 0 };
const selected = defined(first.choices.find((choice) => Object.values(choice.cost).every((amount) => amount === 0)));
const reg = { ...CONTENT, dilemmas: [first, next] };
const gap = reg.balance.minInterruptGapSec;
const step = 1 / reg.balance.tickHz;

function resolve() {
  const presented = { ...fresh(), activeDilemmaId: first.id, presentationSeq: 1 };
  return must(resolveDilemma(presented, first.id, selected.id, reg, presentationToken(presented) ?? ''));
}

describe('unrelated omen spacing', () => {
  it('holds a new omen until the foreground interval has elapsed, then gives the full warning', () => {
    const resolved = deserialize(serialize(resolve()), reg);
    const away = tick(resolved, 30, reg, true);
    let early = away;
    for (let elapsed = step; elapsed < gap - 1e-9; elapsed += step) early = tick(early, step, reg);
    expect(early.pendingDilemma).toBeNull();
    const ready = tick(early, step, reg);
    expect(ready.pendingDilemma?.id).toBe(next.id);
    expect(ready.pendingDilemma?.firesAtSimSec).toBeCloseTo(ready.simTimeSec + (next.omenSec ?? reg.balance.dilemmaOmenSec));
  });

  it('leaves a warning already in progress unchanged', () => {
    const resolved = resolve();
    const pendingDilemma = { id: next.id, firesAtSimSec: resolved.simTimeSec + 2 * step };
    const read = tick({ ...resolved, pendingDilemma }, step, reg);
    expect(read.pendingDilemma).toEqual(pendingDilemma);
    expect(tick(read, step, reg).activeDilemmaId).toBe(next.id);
  });

  it('migrates v31 with no hold and bounds an imported deadline', () => {
    const raw = JSON.parse(serialize(fresh())) as Record<string, unknown>;
    delete raw.nextUnrelatedOmenAtSec;
    expect(deserialize(JSON.stringify({ ...raw, schemaVersion: 31 }), reg).nextUnrelatedOmenAtSec).toBe(0);
    const forged = { ...fresh(), nextUnrelatedOmenAtSec: 1000000 };
    expect(deserialize(serialize(forged), reg).nextUnrelatedOmenAtSec).toBe(gap);
  });
});
