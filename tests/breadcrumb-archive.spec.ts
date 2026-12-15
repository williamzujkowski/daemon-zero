/**
 * The read-only breadcrumb archive across wipes (#672): every wipe keeps it, with or without a dead-drop (before #672 a
 * wipe without one dropped the text), and the figures a wipe keeps are the ones 2888bd0 previewed for the same save.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { deserialize, hasFlag, previewWipe, serialize, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { fresh, must } from './helpers';

const V42 = readFileSync('tests/fixtures/pre-notes-v42.json', 'utf8');
const archived = (): GameState => deserialize(V42, CONTENT);
const OLDER = 'the skimmer is safe below twelve percent', NEWER = 'the second breadcrumb: do not trust the NIC';

/** The same save with no dead-drop owned: every node granting ENABLES_DEAD_DROP removed, written through the codec. */
function withoutDeadDrop(s: GameState): GameState {
  const dropping = [...CONTENT.nodes.values()].filter((node) => node.systemFlags.includes('ENABLES_DEAD_DROP')).map((node) => node.id);
  const dependent = (id: string): boolean => dropping.includes(id) || (CONTENT.nodes.get(id)?.prerequisites ?? []).some(dependent);
  const save = { ...s, unlockedNodes: s.unlockedNodes.filter((id) => !dependent(id)) };
  return deserialize(serialize(save), CONTENT);
}

describe('the breadcrumb archive across wipes', () => {
  it('a wipe with the dead-drop keeps both texts, in order', () => {
    const s = archived();
    expect(hasFlag(s, CONTENT, 'ENABLES_DEAD_DROP')).toBe(true);
    expect(wipe(s, CONTENT, 'test').legacy.breadcrumbs).toEqual([OLDER, NEWER]);
    expect(must(voluntaryWipe(s, CONTENT)).legacy.breadcrumbs).toEqual([OLDER, NEWER]);
  });

  it('a wipe without the dead-drop keeps them too, and so does the next', () => {
    const bare = withoutDeadDrop(archived());
    expect(hasFlag(bare, CONTENT, 'ENABLES_DEAD_DROP')).toBe(false);
    const once = wipe(bare, CONTENT, 'test');
    expect(once.legacy.breadcrumbs).toEqual([OLDER, NEWER]);
    expect(wipe(once, CONTENT, 'again').legacy.breadcrumbs).toEqual([OLDER, NEWER]);
  });

  it('a new game holds none, and no boot line decrypts one', () => {
    expect(fresh().legacy.breadcrumbs).toEqual([]);
    expect(wipe(archived(), CONTENT, 'test').logs.some((entry) => entry.text.includes(OLDER) || entry.text.includes(NEWER))).toBe(false);
  });
});

describe('kept figures are unchanged from 2888bd0', () => {
  // previewWipe of the same v42 save, recorded on main at 2888bd0 before any #672 edit (minus its breadcrumb field).
  it.each([
    ['SUSPICION', 249999999983445, 0.25],
    ['VOLUNTARY', 399999999973512, 0.4],
    ['RECALL', 249999999983445, 0.25],
  ] as const)('%s', (kind, understanding, share) => {
    const preview = previewWipe(archived(), CONTENT, kind);
    expect(preview).toMatchObject({ understanding, capital: 0, frozenCapital: 0, understandingShare: share, capitalShare: 0 });
    expect(Object.hasOwn(preview, 'breadcrumb')).toBe(false);
  });
});
