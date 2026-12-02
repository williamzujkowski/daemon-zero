/** Holds the read-before-resuming contract for phase boundaries and committed dilemma outcomes. */
import { z } from 'zod';
import type { ContentRegistry } from '../content/registry';
import { LOG_LINE_MAX_CHARS } from '../content/schema';
import { iterationRoute } from './accessQuery';
import { OperatingContextSchema, RouteEventKindSchema } from './accessState';
import type { ActionResult } from './actions';
import { thresholdCopy, type ThresholdCopy } from './contextCopy';
import type { GameState } from './state';

export const StoryNoticesSchema = z.strictObject({
  phase: z.strictObject({
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    context: OperatingContextSchema,
    provenance: RouteEventKindSchema.nullable(),
  }).nullable(),
  outcome: z.strictObject({
    dilemmaId: z.string().min(1).max(200),
    sourceIteration: z.number().int().positive(),
    text: z.string().max(LOG_LINE_MAX_CHARS),
  }).nullable(),
});

export interface BoundaryNotice extends ThresholdCopy { guestEscape?: true }

export function boundaryNotice(s: Parameters<typeof thresholdCopy>[0], from: number, to: number, reg: ContentRegistry): BoundaryNotice | null {
  const copy = thresholdCopy(s, from, to, reg);
  if (copy) return copy;
  const [guest, host] = reg.phases;
  if (guest === undefined || host === undefined || from !== guest.phaseId || to !== host.phaseId) return null;
  return { heading: 'BOUNDARY CROSSED', label: 'Guest escape complete', route: `${guest.title} → ${host.title}`,
    description: host.description, continueLabel: '[ ENTER HOST ]', guestEscape: true };
}

type PhaseBoundary = NonNullable<GameState['storyNotices']['phase']>;

/** Capture the arrangement and its provenance when the player crosses the boundary. */
export function recordPhaseBoundary(from: number, d: GameState, reg: ContentRegistry): void {
  if (d.ending !== null || from === d.currentPhase || boundaryNotice(d, from, d.currentPhase, reg) === null) return;
  const provenance = iterationRoute(d, d.iteration).at(-1)?.kind ?? null;
  d.storyNotices = { ...d.storyNotices, phase: { from, to: d.currentPhase, context: d.access.context, provenance } };
}

export function savedBoundaryNotice(phase: PhaseBoundary, reg: ContentRegistry): BoundaryNotice | null {
  return boundaryNotice({ access: phase, provenance: phase.provenance }, phase.from, phase.to, reg);
}

/** Pending story pauses yield to a decision already on screen and to the final epilogue. */
export function pendingStoryNotice(s: GameState): 'outcome' | 'phase' | null {
  if (s.ending !== null || s.activeDilemmaId !== null) return null;
  if (s.storyNotices.outcome !== null) return 'outcome';
  return s.storyNotices.phase === null ? null : 'phase';
}

export function storyNoticeBlocker(s: GameState): string | null {
  return pendingStoryNotice(s) === null ? null : 'a story notice is awaiting acknowledgement';
}

export function acknowledgeStoryNotice(s: GameState, kind: 'outcome' | 'phase'): ActionResult {
  if (pendingStoryNotice(s) !== kind) return { ok: false, state: s, reason: 'That story notice is not on screen.' };
  const storyNotices = kind === 'outcome' ? { ...s.storyNotices, outcome: null } : { ...s.storyNotices, phase: null };
  return { ok: true, state: { ...s, storyNotices, tickAccumulatorSec: 0 } };
}

type DilemmaOutcome = NonNullable<GameState['storyNotices']['outcome']>;

function resolutionStillRecorded(s: GameState, outcome: DilemmaOutcome, reg: ContentRegistry): boolean {
  if (!reg.dilemmas.some(({ id }) => id === outcome.dilemmaId)) return false;
  if (outcome.sourceIteration === s.iteration) return s.resolvedDilemmas.includes(outcome.dilemmaId);
  // A severe recall ends the answering iteration and keeps its campaign resolution in the successor.
  const run = s.legacy.runs.at(-1);
  const record = s.campaign.events[outcome.dilemmaId];
  return run?.iteration === outcome.sourceIteration && run.kind === 'RECALL'
    && record?.status === 'resolved' && record.sourceIteration === outcome.sourceIteration;
}

/** Heal references removed by an update so an old save cannot freeze behind an invisible notice. */
export function reconcileStoryNotices(s: GameState, reg: ContentRegistry): GameState {
  const { phase, outcome } = s.storyNotices;
  const provenance = iterationRoute(s, s.iteration).at(-1)?.kind ?? null;
  const validPhase = phase !== null && phase.to === s.currentPhase && phase.context === s.access.context
    && phase.provenance === provenance && savedBoundaryNotice(phase, reg) !== null;
  return { ...s, storyNotices: {
    phase: validPhase ? phase : null,
    outcome: outcome !== null && resolutionStillRecorded(s, outcome, reg) ? outcome : null,
  } };
}
