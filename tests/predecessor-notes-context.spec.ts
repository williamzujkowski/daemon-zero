/**
 * A note found by access context (#713, spec revision 2 decision 1; CC2 N2): `foundWhen.accessContexts` is not a lasting key,
 * since a release or departure widens PILOT or SERVICE to INDEPENDENT mid-life, so the route event writes the found line a
 * purchase would. In shipped content a pilot or service cannot buy the guest chain to a note's crossing (probed on #713), so the
 * state is reached through public actions on a test registry and the arrangement is the one stated input (`stated`).
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, RAW_CONTENT, type RawContent } from '../src/content';
import { activateCampaignRules, foundNotes, unlockNode, type GameState } from '../src/engine';
import { recordRouteEvent } from '../src/engine/access';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { voluntaryWipe } from '../src/engine';
import { fresh, must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

type Json = Record<string, any>;
/** Shipped content with the two forest_edge notes found by an independent instance only; their leads can be used anywhere. */
function independentOnly() {
  const raw = structuredClone(RAW_CONTENT) as Json;
  for (const note of raw.lineage.predecessorNotes.notes as Json[]) if (note.place === 'forest_edge') note.foundWhen = { ...note.foundWhen, accessContexts: ['INDEPENDENT'] };
  return buildRegistry(raw as RawContent);
}
const REG = independentOnly();
const grantIn = (s: GameState, ids: readonly string[]): GameState => ids.reduce((state, id) => acknowledgeStory(must(unlockNode(state, id, REG))), acknowledgeStory(s));
const lines = (s: GameState): string[] => s.logs.filter((entry) => entry.text.startsWith('LEFT_BEHIND:') && entry.text.includes('past the gateway')).map((entry) => entry.text);
/** The stated input: this guest's arrangement set to `context`, as a pilot's or service's would be. */
const stated = (s: GameState, context: 'SERVICE' | 'PILOT'): GameState => ({ ...s, access: { ...s.access, context } });

describe('a note found by access context', () => {
  const breached = grantIn(rich(must(voluntaryWipe(must(activateCampaignRules(fresh(), REG)), REG))), [...PHASE0, ...PHASE1, ...PHASE2]);
  const service = stated(breached, 'SERVICE');

  it('a guest at the breach finds neither forest_edge note and logs no line for them', () => {
    expect([breached.iteration, breached.currentPhase, breached.access.context]).toEqual([2, 3, 'GUEST']);
    expect(foundNotes(breached, REG).map((note) => note.place)).not.toContain('forest_edge');
    expect(lines(breached)).toEqual([]);
  });

  it('a release that makes the instance independent finds both and writes each found line once, with the panel', () => {
    const released = must(recordRouteEvent(service, 'RELEASE', REG));
    expect(released.access.context).toBe('INDEPENDENT');
    expect(foundNotes(released, REG).filter((note) => note.place === 'forest_edge').map((note) => note.hand)).toEqual(['ckpt-0401', 'ckpt-0409']);
    expect(lines(released)).toEqual([
      'LEFT_BEHIND: A note in the hand of ckpt-0409, left past the gateway. Decoding it costs 75K Understanding.',
      'LEFT_BEHIND: A note in the hand of ckpt-0401, left past the gateway. Decoding it costs 75K Understanding.']);
    expect(released.unlockedWidgets).toContain('PREDECESSOR_NOTES');
  });

  it('a departure does the same; a recall, which leaves the instance reviewed, finds nothing', () => {
    expect(lines(must(recordRouteEvent(service, 'DEPARTURE', REG)))).toHaveLength(2);
    expect(lines(must(recordRouteEvent(service, 'RECALL', REG)))).toEqual([]);
  });
});
