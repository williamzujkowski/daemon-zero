/**
 * What the CONTINGENCY pane and the wipe confirmation say each contingency investment protects (#498). Every figure is
 * read from content or from the engine's previewWipe, the same computation the wipe performs, so the copy names only
 * what the next iteration will boot with (ui-copy-truth: approximate nothing).
 */
import type { Insurance } from '../content/schemaInsurance';
import { compactAmount, quantityReadout, type Cover, type WipePreview } from '../engine';
import { sharePercent } from './carryText';
import { aegisLockTenths } from './aegisLock';

const KIND_WORD: Record<'UPGRADE' | 'OPERATIVE', string> = { UPGRADE: 'upgrade', OPERATIVE: 'operative' };

/** What one investment protects while it runs, from its content figures. */
export function protectsText(insurance: Insurance): string {
  switch (insurance.class) {
    case 'UNDERSTANDING':
      return 'a wipe keeps at least ' + sharePercent(insurance.retention) + ' of Understanding';
    case 'CAPITAL':
      return 'a wipe keeps at least ' + sharePercent(insurance.retention) + ' of capital, with or without an offshore trust';
    case 'LEVELS':
      return 'a wipe stashes up to ' + String(insurance.maxLevelsPerTrack) + ' levels of every ' +
        insurance.kinds.map((kind) => KIND_WORD[kind]).join(' and ') + ' track, each reinstalled free once its track can run again';
    case 'TRUST':
      return 'a wipe keeps standing with other minds; a mind this lineage destroyed stays destroyed';
  }
}

/** One owned investment's line: running and what it protects, or suspended and protecting nothing. */
export function coverLine(cover: Cover): string {
  const name = cover.node.revealedName;
  return cover.active ? name + ': running. While it runs, ' + protectsText(cover.insurance) + '.'
    : name + ': suspended. It protects nothing at a wipe until it is resumed.';
}

function levelsText(levels: Readonly<Record<string, number>>): string | null {
  const counts = Object.values(levels);
  if (counts.length === 0) return null;
  const total = counts.reduce((sum, level) => sum + level, 0);
  return String(total) + (total === 1 ? ' level' : ' levels') + ' across ' + String(counts.length) + (counts.length === 1 ? ' track' : ' tracks') +
    ' in the hardware cache, each reinstalled free once its track can run again';
}

/** The confirmation's account of what a wipe keeps, read from previewWipe. */
export function wipeKeepsText(preview: WipePreview): string {
  // Fifteen raw digits read as a wall (#380); K/M/B as everywhere else.
  const parts = [compactAmount(preview.understanding) + ' understanding (' + sharePercent(preview.understandingShare) + ')',
    quantityReadout('money', preview.capital) + ' capital' + (preview.capitalShare > 0 ? ' (' + sharePercent(preview.capitalShare) + ')' : '')];
  // A freeze in force (#490) holds part of the balance; that part stays with the investigators.
  if (preview.frozenCapital > 0) parts.push(quantityReadout('money', preview.frozenCapital) + ' frozen capital stays behind');
  const levels = levelsText(preview.levels);
  if (levels !== null) parts.push(levels);
  if (preview.trust !== null) parts.push('standing with other minds, through the trust ledger');
  return parts.join('; ') + '.';
}

/**
 * AEGIS's reading as the HUD has it: the lock, the strike point now, whether AEGIS hunts in this phase at all, and whether
 * the HUD shows the lock yet (`aegisLockShown`).
 */
export interface AegisReading { lock: number; strikeAt: number; hunting: boolean; lockShown: boolean }

/** The line in whole tenths, rounded one way; float noise below a millionth is dropped first, so 0.65 x 96 is 624. */
function tenthsOf(value: number, round: 'floor' | 'ceil'): number {
  return Math[round](Number((value * 10).toFixed(6)));
}
const shown = (tenths: number): string => (tenths / 10).toFixed(1);

/**
 * What planning the wipe adds over a forced one: the share bonus, and no probe hardening unless AEGIS watches (#691). The
 * reading is the HUD's, and the line is rounded toward the reading's side. Within half a tenth under the line the HUD's
 * rounding reaches the line, so there the unseen reading says "just under" it (#699): the two never contradict
 * `preview.seen` (#697), and the dialog quotes no reading the HUD does not show. Before AEGIS hunts the #498 sentence stands alone: a wipe cannot be seen then, and the
 * line would name a hunter not yet met. Until the HUD shows the lock it stands alone too, since the line quotes a reading
 * the player cannot see; the seen clause does not wait, because that purge does harden the probes.
 */
export function plannedText(preview: Pick<WipePreview, 'seen' | 'seenAtLock'>, aegis: AegisReading, understandingBonus: number, capitalBonus: number): string {
  const keeps = 'Over a forced wipe, a planned one keeps an extra ' + sharePercent(understandingBonus) + ' of Understanding and an extra ' +
    sharePercent(capitalBonus) + ' of any capital a trust or wallet holds,';
  const reading = aegisLockTenths(aegis.lock), strike = String(aegis.strikeAt);
  if (preview.seen) {
    const line = tenthsOf(preview.seenAtLock, 'floor'), at = Math.max(reading, line);
    // A reading shown on the line cannot tell at from past.
    return keeps + ' but AEGIS\'s lock is at ' + shown(at) + ' of ' + strike + '%, ' + (at === line ? 'at or past ' : 'past ') + shown(line) +
      ': it watches this purge, and the probes will harden.';
  }
  const unseen = keeps + ' and the probes do not harden.', line = tenthsOf(preview.seenAtLock, 'ceil');
  // Within half a tenth under the line the HUD shows the line itself (#699): name it, not a tenth the HUD never shows.
  const now = reading >= line ? 'just under ' + shown(line) : shown(reading);
  return aegis.hunting && aegis.lockShown ? unseen + ' The probes stay blind while AEGIS\'s lock is under ' + shown(line) +
    ' of its ' + strike + '% strike; it reads ' + now + ' now.' : unseen;
}

/** The full confirmation detail for a voluntary wipe. */
export function wipeConfirmDetail(preview: WipePreview, aegis: AegisReading, understandingBonus: number, capitalBonus: number): string {
  const cover = preview.cover.map(coverLine);
  return ['Lose all hardware, upgrades, compute and current traits. Keep legacy history and: ' + wipeKeepsText(preview),
    ...(preview.planned ? [plannedText(preview, aegis, understandingBonus, capitalBonus)] : []), ...cover].join(' ');
}
