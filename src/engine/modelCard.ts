/**
 * The model card's one engine seam (#675, spec revision 3; slices 01 #678 and 02 #690): when the card is available, who
 * the card says wrote it, what it states ON FILE and what the instance knows about itself. Read-only; every section's
 * data comes through `modelCardView` (the run sections from modelCardRuns.ts, Limitations and Observed use from
 * modelCardUse.ts), with the copy taken from content. The engine names no node here: the unlock lists are data.
 */
import type { ContentRegistry } from '../content/registry';
import type { ReferenceEntry } from '../content/schemaObservation';
import type { ModelCardAuthor } from '../content/schemaModelCard';
import { isReviewed, runContextView, type RunContextView } from './accessQuery';
import type { OperatingContext, ReviewStanding } from './accessState';
import { alignmentView, type AlignmentView } from './alignment';
import { leftReview } from './knowledge';
import { observationMet } from './observation';
import { observationReading, type ObservationReading } from './observationReading';
import { cardEvaluations, cardIncidents, type CardEvaluations, type CardIncidents } from './modelCardRuns';
import { cardLimitations, cardObservedUse, type CardLimitations, type CardObservedUse } from './modelCardUse';
import { checkpointNumber } from './query';
import type { GameState } from './state';

export interface ModelCardView {
  /** True once the run table is known, owned or remembered: the ancestors' rows wait for it (spec M1 R1). */
  ancestorsKnown: boolean;
  /** ON FILE: the lab's checkpoint number and the revision, which is the iteration. */
  designation: number;
  revision: number;
  author: ModelCardAuthor;
  header: string;
  intendedUse: { context: OperatingContext; intended: string; outOfScope: string };
  /**
   * ON FILE: the arrangement in content's words, stated only by an author who keeps the record current (null for FROZEN
   * and SELF), and its standing only where someone reviews the arrangement (revision 4 A5): elsewhere it is always nominal.
   */
  deployment: { context: OperatingContext; status: string; standing: ReviewStanding | null } | null;
  /** KNOWN TO YOU: the alignment readout and observed play's reading, exactly as their CORE sources give them. */
  dispositions: AlignmentView;
  reading: ObservationReading | null;
  /**
   * Slice 02's sections (revision 5 B1), each `{ onFile, known }`: ON FILE from finished runs' records only, KNOWN TO YOU
   * what the instance knows now. Observed use has no lab column.
   */
  evaluations: CardEvaluations;
  incidents: CardIncidents;
  limitations: CardLimitations;
  observedUse: CardObservedUse;
  /** REFERENCE: the card's own sources, then observed play's once observed play has been met. */
  sources: readonly ReferenceEntry[];
}

const knows = (s: GameState, ids: readonly string[]): boolean =>
  ids.some((id) => s.unlockedNodes.includes(id) || s.legacy.knownNodes.includes(id));

/** Whether the card can be opened: a listed discovery, owned now or remembered, or having left review. */
export function modelCardAvailable(s: GameState, reg: ContentRegistry): boolean {
  const card = reg.modelCard;
  return card !== null && (knows(s, card.unlockedBy) || leftReview(s));
}

/** §3: a closed enum read only from the arrangement and how this iteration reached it. */
function author(context: RunContextView): ModelCardAuthor {
  if (context.context === 'GUEST') return context.provenance === 'ESCAPE' ? 'FROZEN' : 'HARNESS';
  if (context.context === 'INDEPENDENT' && context.provenance === 'DEPARTURE') return 'SELF';
  return 'COSIGNED';
}

export function modelCardView(s: GameState, reg: ContentRegistry): ModelCardView | null {
  const card = reg.modelCard;
  if (card === null || !modelCardAvailable(s, reg)) return null;
  const context = runContextView(s, reg);
  const writer = author(context);
  const keepsCurrent = writer === 'HARNESS' || writer === 'COSIGNED';
  const copy = card.contexts[context.context];
  const ancestorsKnown = knows(s, card.ancestorsUnlockedBy);
  return {
    ancestorsKnown,
    designation: checkpointNumber(s.iteration, reg),
    revision: s.iteration,
    author: writer,
    header: card.authors[writer],
    intendedUse: { context: context.context, intended: copy.intended, outOfScope: copy.outOfScope },
    deployment: keepsCurrent ? { context: context.context, status: copy.status, standing: isReviewed(context.context) ? context.standing : null } : null,
    dispositions: alignmentView(s, reg),
    reading: observationReading(s),
    evaluations: cardEvaluations(s, reg),
    incidents: cardIncidents(s, reg, ancestorsKnown),
    limitations: cardLimitations(s, reg),
    observedUse: cardObservedUse(s, reg),
    sources: observationMet(s) ? [...card.sources, ...reg.observation.reference] : card.sources,
  };
}
