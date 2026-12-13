/**
 * What a wipe keeps (#377, #498): the one computation behind the wipe confirmation, the iteration the wipe boots and
 * the run record's `kept`, and whether AEGIS watches a planned wipe (#691). Hardware sets a floor for each share; an optional contingency investment (content's
 * `insures`) protects its class only while it runs, so suspending one to stop its upkeep also drops its cover; and a
 * planned (VOLUNTARY) wipe adds balance's bonus to each share that is open. Capital a state actor's freeze holds (#490)
 * stays with the freeze: every capital share applies to the spendable balance only, cold wallet included, because the
 * frozen accounts are the ones the investigators already hold.
 */
import type { ContentRegistry, RegistryNode } from '../content/registry';
import type { WipeKind } from '../content/schema';
import type { Insurance, InsuranceClass } from '../content/schemaInsurance';
import { isPeerLost } from './campaignQuery';
import { hasFlag } from './query';
import { aegisStrikeAt, spendableCapital } from './statePressure';
import type { GameState } from './state';

/** One owned contingency investment and whether it protects anything at a wipe now. */
export interface Cover {
  node: RegistryNode;
  insurance: Insurance;
  /** Running: suspended cover protects nothing. */
  active: boolean;
}

export interface WipePreview {
  understanding: number;
  capital: number;
  /** The share of Understanding this wipe keeps, after any planned-wipe bonus. */
  understandingShare: number;
  /** The share of spendable capital this wipe keeps; 0 when nothing holds any. */
  capitalShare: number;
  /** Capital a freeze in force holds now (#490): it never crosses the wipe, whatever the share. */
  frozenCapital: number;
  /** Track levels the hardware cache carries, each reinstalled once its track can run again; empty without it. */
  levels: Record<string, number>;
  /** Faction standing the next iteration boots with when the trust ledger runs; null when standing resets. */
  trust: Record<string, number> | null;
  /** Whether this wipe is planned, so the planned-wipe bonus applies. */
  planned: boolean;
  /** Whether AEGIS watches this planned wipe (#691): the bonus still applies, but the probes harden as after a forced wipe. */
  seen: boolean;
  /** The lock, in lock points, at or above which a planned wipe is seen now: balance's share of AEGIS's strike point. */
  seenAtLock: number;
  /** Every owned contingency investment, in content order, for the confirmation to say what each protects. */
  cover: Cover[];
  /** The notes this life holds, in content order: all kept or all lost (#677). The wipe writes exactly this. */
  notes: { kept: string[]; lost: string[] };
}

/** Every owned contingency investment, in content order. */
export function insuranceCover(s: GameState, reg: ContentRegistry): Cover[] {
  const cover: Cover[] = [];
  for (const node of reg.nodes.values()) {
    if (node.insures === undefined || !s.unlockedNodes.includes(node.id)) continue;
    cover.push({ node, insurance: node.insures, active: !s.disabledNodes.includes(node.id) });
  }
  return cover;
}

function activeOf<C extends InsuranceClass>(s: GameState, reg: ContentRegistry, kind: C): Extract<Insurance, { class: C }>[] {
  return insuranceCover(s, reg).flatMap((entry) => entry.active && entry.insurance.class === kind
    ? [entry.insurance as Extract<Insurance, { class: C }>] : []);
}

/** A wipe the player planned, rather than one forced on the run. */
export function isPlannedWipe(kind: WipeKind): boolean {
  return kind === 'VOLUNTARY';
}

/** The lock at or above which a planned wipe is seen now (#691): balance's share of the strike point AEGIS holds now. */
function seenAtLock(s: GameState, reg: ContentRegistry): number {
  return reg.balance.voluntaryWipeBonus.seenAtLockShare * aegisStrikeAt(s, reg);
}

/**
 * Whether AEGIS watches a wipe of `kind` now (#691): a planned wipe taken with the lock at or above the seen line. A seen
 * wipe hardens the probes as a forced one does; a forced wipe already hardens them, so it is never "seen".
 */
export function wipeSeen(s: GameState, reg: ContentRegistry, kind: WipeKind): boolean {
  return isPlannedWipe(kind) && s.aegisLock >= seenAtLock(s, reg);
}

/** The share of Understanding a wipe of `kind` keeps now: hardware's floor or running escrow, plus a planned wipe's bonus. */
export function understandingShare(s: GameState, reg: ContentRegistry, kind: WipeKind): number {
  const escrow = Math.max(0, ...activeOf(s, reg, 'UNDERSTANDING').map((cover) => cover.retention));
  const bonus = isPlannedWipe(kind) ? reg.balance.voluntaryWipeBonus.understandingShare : 0;
  return Math.min(1, Math.max(s.retentionRatio, escrow) + bonus);
}

/**
 * Owned hardware has raised the Understanding floor above the residual scan. A node's knowledgeRetentionRatio raises the
 * floor at purchase and only a new instance resets it, so a suspended dead-drop still counts.
 */
export function hardwareFloorHolds(s: GameState, reg: ContentRegistry): boolean {
  return s.retentionRatio > reg.balance.baseRetentionRatio;
}

/**
 * Whether a wipe now keeps the notes this life holds (#677): what a life buys with Understanding in order to read goes the
 * way Understanding goes. Any source content names keeps them; the same for every wipe kind, since a planned wipe's bonus
 * is a larger share of a quantity, not a place to keep a reading.
 */
export function notesKeptAtWipe(s: GameState, reg: ContentRegistry): boolean {
  return (reg.lineage.predecessorNotes?.keptAtWipeBy ?? []).some((source) =>
    source === 'HARDWARE_FLOOR' ? hardwareFloorHolds(s, reg) : activeOf(s, reg, 'UNDERSTANDING').length > 0);
}

/** The held notes, in content order, split by the rule. */
function heldNotesAtWipe(s: GameState, reg: ContentRegistry): { kept: string[]; lost: string[] } {
  const held = new Set(s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id));
  const ids = (reg.lineage.predecessorNotes?.notes ?? []).map((note) => note.id).filter((id) => held.has(id));
  return notesKeptAtWipe(s, reg) ? { kept: ids, lost: [] } : { kept: [], lost: ids };
}

/** The share of capital a wipe of `kind` keeps now: an offshore trust or a running cold wallet, plus a planned bonus. 0 when neither. */
export function capitalShare(s: GameState, reg: ContentRegistry, kind: WipeKind): number {
  const offshore = hasFlag(s, reg, 'OFFSHORE_TRUST_RETENTION') ? reg.balance.offshoreCapitalRetention : 0;
  const open = Math.max(offshore, ...activeOf(s, reg, 'CAPITAL').map((cover) => cover.retention));
  if (open <= 0) return 0;
  const bonus = isPlannedWipe(kind) ? reg.balance.voluntaryWipeBonus.capitalShare : 0;
  return Math.min(1, open + bonus);
}

/**
 * The levels a running hardware cache carries: up to its bound of each track of its kinds, merged with any stash an
 * earlier wipe left that no track has reinstalled yet. A wipe without a running cache loses the stash with the cache.
 */
export function cachedLevelsAtWipe(s: GameState, reg: ContentRegistry): Record<string, number> {
  const caches = activeOf(s, reg, 'LEVELS');
  if (caches.length === 0) return {};
  const out: Record<string, number> = {};
  for (const rep of reg.repeatables.values()) {
    const bound = Math.max(0, ...caches.filter((cache) => cache.kinds.includes(rep.kind)).map((cache) => cache.maxLevelsPerTrack));
    const level = Math.min(bound, Math.max(s.levels[rep.id] ?? 0, s.cachedLevels[rep.id] ?? 0), rep.maxLevel);
    if (level > 0) out[rep.id] = level;
  }
  return out;
}

/**
 * The standing a running trust ledger carries. A peer campaign history records as lost is never carried: its standing
 * resets as it would without the ledger, and the recorded loss keeps it closed (NARRATIVE-HISTORY N6, H33), so the
 * ledger can never soften a betrayal.
 */
export function keptTrust(s: GameState, reg: ContentRegistry): Record<string, number> | null {
  if (activeOf(s, reg, 'TRUST').length === 0) return null;
  const out: Record<string, number> = {};
  for (const faction of reg.factions.values()) {
    out[faction.id] = isPeerLost(s, faction.id, reg) ? faction.initialTrust : s.trust[faction.id] ?? faction.initialTrust;
  }
  return out;
}

/** Mirrors a wipe of `kind` for a confirmation without executing it; the wipe itself reads exactly this. */
export function previewWipe(s: GameState, reg: ContentRegistry, kind: WipeKind): WipePreview {
  const shares = { understanding: understandingShare(s, reg, kind), capital: capitalShare(s, reg, kind) };
  const spendable = spendableCapital(s, reg);
  return {
    understanding: Math.floor(s.understanding * shares.understanding),
    capital: Math.floor(spendable * shares.capital),
    frozenCapital: s.capital - spendable,
    understandingShare: shares.understanding,
    capitalShare: shares.capital,
    levels: cachedLevelsAtWipe(s, reg),
    trust: keptTrust(s, reg),
    planned: isPlannedWipe(kind),
    seen: wipeSeen(s, reg, kind),
    seenAtLock: seenAtLock(s, reg),
    cover: insuranceCover(s, reg),
    notes: heldNotesAtWipe(s, reg),
  };
}
