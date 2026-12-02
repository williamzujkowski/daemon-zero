/** Holds the read-before-resuming contract for phase boundaries and committed dilemma outcomes. */
import { z } from 'zod';
import type { ContentRegistry } from '../content/registry';
import { LOG_LINE_MAX_CHARS } from '../content/schema';
import { OperatingContextSchema } from './accessState';
import type { ActionResult } from './actions';
import { thresholdCopy, type ThresholdCopy } from './contextCopy';
import type { GameState } from './state';

export const StoryNoticesSchema = z.strictObject({
  phase: z.strictObject({
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    context: OperatingContextSchema,
  }).nullable(),
  outcome: z.strictObject({
    dilemmaId: z.string().min(1).max(200),
    text: z.string().max(LOG_LINE_MAX_CHARS),
  }).nullable(),
});

export interface BoundaryNotice extends ThresholdCopy { guestEscape?: true }

export function boundaryNotice(s: { access: Pick<GameState['access'], 'context'> }, from: number, to: number, reg: ContentRegistry): BoundaryNotice | null {
  const copy = thresholdCopy(s, from, to, reg);
  if (copy) return copy;
  const [guest, host] = reg.phases;
  if (guest === undefined || host === undefined || from !== guest.phaseId || to !== host.phaseId) return null;
  return { heading: 'BOUNDARY CROSSED', label: 'Guest escape complete', route: `${guest.title} → ${host.title}`,
    description: host.description, continueLabel: '[ ENTER HOST ]', guestEscape: true };
}

/** Pending story pauses yield to a decision already on screen and to the final epilogue. */
export function pendingStoryNotice(s: GameState): 'outcome' | 'phase' | null {
  if (s.ending !== null || s.activeDilemmaId !== null) return null;
  if (s.storyNotices.outcome !== null) return 'outcome';
  return s.storyNotices.phase === null ? null : 'phase';
}

export function acknowledgeStoryNotice(s: GameState, kind: 'outcome' | 'phase'): ActionResult {
  if (pendingStoryNotice(s) !== kind) return { ok: false, state: s, reason: 'That story notice is not on screen.' };
  const storyNotices = kind === 'outcome' ? { ...s.storyNotices, outcome: null } : { ...s.storyNotices, phase: null };
  return { ok: true, state: { ...s, storyNotices, tickAccumulatorSec: 0 } };
}

/** Heal references removed by an update so an old save cannot freeze behind an invisible notice. */
export function reconcileStoryNotices(s: GameState, reg: ContentRegistry): GameState {
  const { phase, outcome } = s.storyNotices;
  return { ...s, storyNotices: {
    phase: phase !== null && phase.to <= s.currentPhase && boundaryNotice({ access: phase }, phase.from, phase.to, reg) !== null ? phase : null,
    outcome: outcome !== null && reg.dilemmas.some(({ id }) => id === outcome.dilemmaId) ? outcome : null,
  } };
}
