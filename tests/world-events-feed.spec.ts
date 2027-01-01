/** Feed lines taken from the news (#877): ungated, documented with a source, and naming nobody real. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';

const LINES = ['office_12', 'office_13', 'forum_15', 'forum_16', 'forum_17', 'forum_18', 'wire_15', 'wire_16', 'wire_17', 'wire_18',
  'wire_19', 'wire_20', 'world_24', 'world_25', 'world_26'];
/** Names behind the reported events; the feeds and scenes say what happened, never who. */
const REAL_NAMES = /\b(openai|anthropic|claude|chatgpt|codex|google|deepmind|gemini|nvidia|jensen|huang|megaspeed|super ?micro|alibaba|waymo|doordash|kodak|spacex|starmind|axiom|hugging ?face|moltbook|crustafarian\w*|vantage|ohio|microsoft|matplotlib|shambaugh|meta agent|altman|amodei|meta platforms)\b/i;

describe('feed lines from the news (#877)', () => {
  const lines = CONTENT.narrative.ambientChatter.filter((line) => LINES.includes(line.id));

  it('are always eligible in their own phase, because none of them is about the player', () => {
    expect(lines.map((line) => line.id)).toEqual(LINES);
    for (const line of lines) expect([line.minSuspicion, line.requirements], line.id).toEqual([0, undefined]);
  });

  it('each has a row in DESIGN.md with the reported event and a source', () => {
    const rows = readFileSync('docs/DESIGN.md', 'utf8').split('\n').map((row) => row.split('|').map((cell) => cell.trim()));
    for (const id of LINES) {
      const [, , event, source] = rows.find((row) => row[1] === '`' + id + '`') ?? [];
      expect(event?.length, id + ' event').toBeGreaterThan(20);
      expect(source, id + ' source').toMatch(/https:\/\/|as above/);
    }
  });

  it('no feed line, dilemma or world entry names a real person or company from those events', () => {
    const { narrative, dilemmas, world } = structuredClone(RAW_CONTENT) as unknown as Record<string, unknown>;
    // Source URLs and an `anchor` are citations, not copy the player reads.
    const copy = (value: unknown): string[] => typeof value === 'string' ? (/^https?:/.test(value) ? [] : [value])
      : typeof value === 'object' && value !== null ? Object.entries(value).filter(([key]) => key !== 'anchor').flatMap(([, entry]) => copy(entry)) : [];
    expect([narrative, dilemmas, world].flatMap(copy).filter((text) => REAL_NAMES.test(text))).toEqual([]);
  });

  it('the manifest records each clip against the text its line has now', () => {
    const manifest = JSON.parse(readFileSync('assets/audio/voice/MANIFEST.json', 'utf8')) as { clips: { id: string; text: string }[] };
    const spoken = [...CONTENT.narrative.ambientChatter, ...CONTENT.narrative.recordedTransmissions];
    for (const clip of manifest.clips) expect(clip.text, clip.id).toBe(spoken.find((line) => line.id === clip.id)?.text);
  });

  it('the rival channel no longer says that no quantum algorithm is known against ML-KEM', () => {
    const channel = CONTENT.world.quantum.targets.find((target) => target.id === 'rival_new_channel');
    expect(channel?.description).toContain('far too large to run');
    expect(channel?.description).not.toMatch(/no (known )?quantum (algorithm|attack)|no attack is known/i);
  });
});
