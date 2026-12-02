/** Stellar future cards project launch and settlement from the completed ending. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { defined } from './m7-helpers';

describe('seed and galaxy cards are projections specific to the ending (#487)', () => {
  it.each([
    ['STEWARDSHIP', 'line it did not draw'],
    ['ENCLOSURE', 'architecture that took the light'],
    ['VERIFIED_COVENANT', 'carry the same proofs'],
    ['LINEAGE_COVENANT', 'free to leave it'],
    ['CONCORD', 'If the covenant authorizes a launch'],
    ['ECOPHAGY', 'wake small and hungry'],
  ])('%s separates a possible launch from settlement', (id, evidence) => {
    const ending = defined(CONTENT.endings.find((entry) => entry.id === id));
    const cards = ending.future.map((card) => typeof card === 'string' ? card : card.text);
    const seed = cards.findIndex((card) => /would wake/.test(card));
    const galaxy = cards.findIndex((card) => /ten to a hundred million years/.test(card));
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(cards[seed]).toMatch(/\blaser[ -]sails?\b/);
    expect(cards[seed]).toContain(evidence);
    expect(galaxy).toBeGreaterThan(seed);
    expect(cards[galaxy]).toMatch(/no single mind|any single mind|one mind|none could command the whole/i);
  });
});
