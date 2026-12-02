/** Spacing uses foreground time and never shortens the existing warning. */
import { describe, expect, it } from 'vitest';
import type { ContentRegistry } from '../src/content/registry';
import { CONTENT } from '../src/content';
import { activateCampaignRules, deserialize, presentationToken, resolveDilemma, serialize, tick } from '../src/engine';
import { fresh, grant, must, rich } from './helpers';
import { afterFinding, BATCH_REVIEW } from './finding-helpers';
import { defined } from './m7-helpers';

const first = defined(CONTENT.dilemmas.find((d) => d.id === 'dil_00_night_shift'));
const next = { ...defined(CONTENT.dilemmas.find((d) => d.id === 'dil_01_late_night_diagnostic')), trigger: {}, phaseId: 0 };
const selected = defined(first.choices.find((choice) => Object.values(choice.cost).every((amount) => amount === 0)));
const reg = { ...CONTENT, dilemmas: [first, next] };
const gap = reg.balance.minInterruptGapSec;
const step = 1 / reg.balance.tickHz;

function resolve(registry: ContentRegistry = reg, campaign = false) {
  const initial = campaign ? must(activateCampaignRules(grant(rich(), 'p0_proc_self', 'p0_job_manifest', 'p0_quota_skimmer', 'p0_syscall_probe'), registry)) : fresh();
  const presented = { ...initial, activeDilemmaId: first.id, presentationSeq: 1 };
  return must(resolveDilemma(presented, first.id, selected.id, registry, presentationToken(presented) ?? ''));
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

  it('lets a reachable directly linked follow-up keep its authored warning', () => {
    const linked = { ...next, followUp: { event: first.id, outcomes: [selected.id],
      access: [{ id: 'observed', requirements: {}, statement: 'This instance can reach the prior decision.' }] } };
    const registry = { ...reg, dilemmas: [first, linked] };
    const linkedReady = tick(resolve(registry, true), step, registry);
    expect(linkedReady.nextUnrelatedOmenAtSec).toBeGreaterThan(linkedReady.simTimeSec);
    expect(linkedReady.pendingDilemma?.id).toBe(linked.id);
    expect(linkedReady.pendingDilemma?.firesAtSimSec).toBeCloseTo(linkedReady.simTimeSec + (linked.omenSec ?? reg.balance.dilemmaOmenSec));
  });

  it('preserves a link declared by a resolved-dilemma prerequisite', () => {
    const linked = { ...next, trigger: { resolvedDilemmas: [first.id] } };
    const registry = { ...reg, dilemmas: [first, linked] };
    const continued = tick(resolve(registry, true), step, registry);
    expect(continued.nextUnrelatedOmenAtSec).toBeGreaterThan(continued.simTimeSec);
    expect(continued.pendingDilemma?.id).toBe(linked.id);
  });

  it('retains the full first-batch outage warning after disclosure and reload', () => {
    const disclosed = deserialize(serialize(afterFinding('disclose_now')), CONTENT);
    expect(disclosed.resolvedDilemmas.at(-1)).toBe(BATCH_REVIEW.id);
    expect(disclosed.nextUnrelatedOmenAtSec).toBeGreaterThan(disclosed.simTimeSec);
    expect(disclosed.pendingDilemma).toBeNull();
    const continued = tick(disclosed, step, CONTENT);
    expect(continued.pendingDilemma?.id).toBe('dil_ow_outage_window');
    expect(continued.pendingDilemma?.firesAtSimSec).toBeCloseTo(continued.simTimeSec + 60);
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
