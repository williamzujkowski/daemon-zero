/** Holds the read-before-resuming contract for phase boundaries and committed dilemma outcomes. */
import { z } from 'zod';
import type { ContentRegistry } from '../content/registry';
import { LOG_LINE_MAX_CHARS, type Dilemma, type DilemmaChoice } from '../content/schema';
import { tracedRival } from '../content/schemaConflict';
import { iterationRoute } from './accessQuery';
import { OperatingContextSchema, RouteEventKindSchema } from './accessState';
import type { ActionResult } from './actions';
import { isCampaignActive } from './campaignQuery';
import { thresholdCopy, type ThresholdCopy } from './contextCopy';
import type { GameState } from './state';
import { fmt } from './util';

export const StoryNoticesSchema = z.strictObject({
  phase: z.strictObject({
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    context: OperatingContextSchema,
    provenance: RouteEventKindSchema.nullable(),
  }).nullable(),
  outcome: z.strictObject({
    dilemmaId: z.string().min(1).max(200),
    choiceId: z.string().min(1).max(200),
    sourceIteration: z.number().int().positive(),
    logSeq: z.number().int().positive().nullable(),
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

/** A snapshot can match different authored arrangements. The committed log pins which wording the player read. */
function matchesAuthoredOutcome(dilemma: Dilemma, choice: DilemmaChoice, text: string, reg: ContentRegistry): boolean {
  const templates = [choice.effects.logText];
  for (const variant of reg.routeCopy.dilemmas) {
    if (variant.dilemma !== dilemma.id) continue;
    const copy = variant.choices.find((entry) => entry.id === choice.id)?.logText;
    if (copy !== undefined) templates.push(copy);
  }
  if (templates.includes(text)) return true;
  if (dilemma.trigger.lastRaid?.named !== true) return false;
  // The choice log already captured the actual attribution. Only authored substitutions may validate that snapshot.
  return reg.world.conflict.raids.filter(tracedRival).some(({ attacker }) => {
    const vars: Record<string, string> = { attacker: attacker.name };
    if (attacker.collateral !== undefined) vars.collateral = attacker.collateral;
    return templates.some((template) => fmt(template, vars) === text);
  });
}

function resolutionStillRecorded(s: GameState, outcome: DilemmaOutcome, reg: ContentRegistry): boolean {
  const dilemma = reg.dilemmas.find(({ id }) => id === outcome.dilemmaId);
  const choice = dilemma?.choices.find(({ id }) => id === outcome.choiceId);
  if (!dilemma || !choice || !matchesAuthoredOutcome(dilemma, choice, outcome.text, reg)) return false;
  const record = s.campaign.events[outcome.dilemmaId];
  const played = record?.status === 'resolved' && record.origin === 'play' && record.outcome === outcome.choiceId;
  if (outcome.sourceIteration === s.iteration) {
    if (s.resolvedDilemmas.at(-1) !== outcome.dilemmaId) return false;
    if (isCampaignActive(s) && dilemma.campaign?.recurrence === 'once_per_campaign' &&
      (!played || record.sourceIteration === null || record.sourceIteration > s.iteration)) return false;
    return s.logs.some((entry) => entry.seq === outcome.logSeq && entry.simTimeSec === s.simTimeSec &&
      entry.category === choice.effects.logCategory && entry.text === outcome.text);
  }
  // A severe recall replaces the source log. Its run record and exact campaign ruling still prove the choice.
  const run = s.legacy.runs.at(-1);
  return outcome.logSeq === null && played && record.sourceIteration === outcome.sourceIteration &&
    run?.iteration === outcome.sourceIteration && run.kind === 'RECALL' && run.recall === choice.review?.recall;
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
