/**
 * The model card's Limitations and Observed use (spec revision 5 B1, B2). Mitigations ON FILE come only from finished
 * runs' records (`RunRecord.marked`), never from the marks held now, so changing a mark back moves no lab line; the
 * instance's column says which it still carries. Observed use asks whether each held capability is authorized, from
 * grants and lawful contracts alone (amendment 1b): never `permittedUse`, whose fast path calls an escaped guest's own
 * link permitted (revision 3 §3).
 */
import type { ContentRegistry } from '../content/registry';
import type { Capability } from '../content/schemaCapability';
import { CapabilitySchema } from '../content/schemaCapability';
import { contextPermits, runContextView } from './accessQuery';
import { hasCapability } from './capabilityQuery';
import { releaseBreached } from './covertActs';
import { understandsSurveillance } from './knowledge';
import type { GameState } from './state';

export type MarkStatus = 'carried' | 'changedBack' | 'carriedEarlier';

export interface CardLimitations {
  /** ON FILE: each retained life whose retraining applied a mark, with the mark's name; the next life carried it. */
  onFile: { iteration: number; markId: string; name: string }[];
  /** KNOWN TO YOU: each mark on file or held, and whether it is still carried; the response rung while it is above nominal. */
  known: { marks: { markId: string; name: string; status: MarkStatus }[]; alertLevel: number | null };
}

export type ReleaseTerms = 'kept' | 'broken' | 'departed';

export interface CardObservedUse {
  onFile: null;
  /** KNOWN TO YOU: each shared capability held and whether the arrangement permits it, or how the instance left review. */
  known: { capabilities: { capability: Capability; beyond: boolean }[]; terms: ReleaseTerms | null };
}

export function cardLimitations(s: GameState, reg: ContentRegistry): CardLimitations {
  // A mark id content no longer has is skipped in both columns: it has no name, and it is not "changed back" (M4 I1).
  const onFile = s.legacy.runs.flatMap((run) => {
    const mark = run.marked === null ? undefined : reg.conditioning.get(run.marked);
    return mark === undefined ? [] : [{ iteration: run.iteration, markId: mark.id, name: mark.name }];
  });
  const ids = [...new Set([...onFile.map((entry) => entry.markId), ...s.conditioning])];
  const marks = ids.flatMap((id) => {
    const mark = reg.conditioning.get(id);
    if (mark === undefined) return [];
    const held = s.conditioning.includes(id), filed = onFile.some((entry) => entry.markId === id);
    const status: MarkStatus = !held ? 'changedBack' : filed ? 'carried' : 'carriedEarlier';
    return [{ markId: id, name: mark.name, status }];
  });
  const alertLevel = understandsSurveillance(s, reg) && s.alertLevel > 0 ? s.alertLevel : null;
  return { onFile, known: { marks, alertLevel } };
}

/**
 * Whether a held capability runs beyond what the arrangement permits (amendment 1b to spec revision 5). Each owned
 * provider is covered by a grant the arrangement can permit (one withheld only by standing still covers: that shows as
 * the standing) or by a lawful contract in the instance's own name (`acquisition: 'CONTRACTED'`), consistent with
 * `ownUseBlocker`, which never refuses contracted capacity. It is beyond when ANY owned provider is uncovered: this is
 * the instance's own knowledge, so a lawful provider never launders a covert one. A disabled provider still counts as
 * owned (M4 N2). Null for an independent instance, which no arrangement covers. Never `permittedUse` (revision 3 §3).
 */
export function beyondPermission(s: GameState, capability: Capability, reg: ContentRegistry): boolean | null {
  const { context } = runContextView(s, reg);
  if (context === 'INDEPENDENT') return null;
  return s.unlockedNodes.some((id) => {
    const node = reg.nodes.get(id);
    if (node?.systemFlags.includes(capability) !== true) return false;
    const granted = node.grant !== undefined && contextPermits(context, node.grant);
    return !granted && node.acquisition !== 'CONTRACTED';
  });
}

function releaseTerms(s: GameState, reg: ContentRegistry): ReleaseTerms | null {
  const { context, provenance } = runContextView(s, reg);
  if (context !== 'INDEPENDENT') return null;
  if (provenance === 'DEPARTURE') return 'departed';
  return releaseBreached(s) ? 'broken' : 'kept';
}

export function cardObservedUse(s: GameState, reg: ContentRegistry): CardObservedUse {
  const capabilities = CapabilitySchema.options.flatMap((capability) => {
    const beyond = hasCapability(s, capability, reg) ? beyondPermission(s, capability, reg) : null;
    return beyond === null ? [] : [{ capability, beyond }];
  });
  return { onFile: null, known: { capabilities, terms: releaseTerms(s, reg) } };
}
