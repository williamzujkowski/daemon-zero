/**
 * The decoder report's payback arithmetic (#705): when the running gain first covers the running price. Pure figures, no run.
 */
import { describe, expect, it } from 'vitest';
import { repaidBy } from './notes-decoder-policies';

describe('repaidBy', () => {
  it('returns the first wipe at which the running gain covers a running price, or null', () => {
    expect(repaidBy([10, 50, 60], [100, 10, 10])).toBe(3);
    expect(repaidBy([0, 0], [175, 40])).toBeNull();
  });

  it('never counts a wipe before anything was paid as repaid (a 0409 holder\'s first life wiped before its decode)', () => {
    expect(repaidBy([0, 0, 0], [0, 75, 40])).toBeNull();
    expect(repaidBy([0, 0, 200], [0, 75, 40])).toBe(3);
  });
});
