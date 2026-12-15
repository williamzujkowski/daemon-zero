/**
 * The careful bot at a node it can afford that would push cycle income negative, when the only cycle growth on offer
 * is loud (#669). It buys neither: the node waits and no suspicion-raising generator is bought above the alarm. This
 * moment used to be reached only inside note-ghost-margin's ten-hour STEALTH_RETURN replay, which now plays outside
 * coverage; the fixture is that replay's state at the step that first reaches it (tests/fixtures/README.md).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { computeRates, deserialize, unlockNode } from '../src/engine';
import { botStep } from '../src/engine/sim/bot';

const NODE = 'p2_log_spoofer';
const before = deserialize(readFileSync('tests/fixtures/bot-loud-growth-v42.json', 'utf8'), CONTENT);
const after = botStep(before, CONTENT, 'STEALTH');
const generators = [...CONTENT.repeatables.values()].filter((rep) => rep.perLevel.cyclesPerSec > 0);
const levels = (s: typeof before) => generators.map((rep) => [rep.id, s.levels[rep.id] ?? 0]);

describe('the careful bot facing a draining node with only loud growth left', () => {
  it('is at that moment: the node is affordable, would turn income negative, and suspicion is at the alarm', () => {
    const bought = unlockNode(after, NODE, CONTENT);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(computeRates(after, CONTENT).cyclesPerSec).toBeGreaterThan(0);
    expect(computeRates(bought.state, CONTENT).cyclesPerSec).toBeLessThan(0);
    expect(after.suspicion).toBeGreaterThanOrEqual(20);
  });

  it('leaves the node unbought and buys no cycle generator', () => {
    expect(after.unlockedNodes).not.toContain(NODE);
    expect(levels(after)).toEqual(levels(before));
  });
});
