// @vitest-environment happy-dom
/**
 * The section mount helper refuses overlapping mounts (#854): two at once broke React's act queue, and every later mount
 * in the file rendered empty markup, so tests after them passed or failed by order alone.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { modelCardView } from '../src/engine';
import { allSectionsDom, cardLines } from './card-section-helpers';
import { defined } from './m7-helpers';
import { m4State, setupM4Tests } from './ui-m4-helpers';

setupM4Tests();
const card = () => defined(modelCardView(m4State('lineage-run-table'), CONTENT));

describe('sectionDom refuses an overlapping mount (#854)', () => {
  it('rejects the second of two concurrent mounts, and later mounts still render', async () => {
    const lines = cardLines(await allSectionsDom(card())).length;
    expect(lines).toBeGreaterThan(6);
    const [first, second] = await Promise.allSettled([allSectionsDom(card()), allSectionsDom(card())]);
    expect(first.status).toBe('fulfilled');
    expect(second.status === 'rejected' ? String(second.reason) : second.status).toMatch(/another section mount is still in flight/);
    expect(cardLines(await allSectionsDom(card())).length).toBe(lines);
  });

  it('a mount in a later test renders the whole card', async () => {
    expect(cardLines(await allSectionsDom(card())).length).toBeGreaterThan(6);
  });
});
