import { Pressable, Text } from '../PhaseTheme';
/**
 * Says the message slot is closed (#672), pins one disclosed clue, lists contingency insurance (#498) and confirms the
 * engine's exact wipe retention: the confirmation reads previewWipe, the same computation the wipe performs, decoded notes
 * included (#677), whether AEGIS watches the wipe (#691), and whether a pinned clue is kept (#722).
 */
import { useState } from 'react';
import { CONTENT } from '../../content';
import { aegisStrikeAt, previewWipe, understandingShare, voluntaryWipe } from '../../engine';
import { gameRuntime } from '../../app/session';
import ConfirmDialog from '../ConfirmDialog';
import KeptBreadcrumbs from '../KeptBreadcrumbs';
import CluePin from './CluePin';
import Insurance from './Insurance';
import { sharePercent } from '../carryText';
import { wipeConfirmDetail } from '../insuranceText';
import { aegisLockShown } from '../aegisLock';
import { notesConfirmText } from '../noteText';
import { clueConfirmText } from '../clueText';
import { useGame } from '../state';
import { theme } from '../theme';

const BONUS = CONTENT.balance.voluntaryWipeBonus;

function RetentionReadout() {
  const forced = useGame((game) => sharePercent(understandingShare(game, CONTENT, 'SUSPICION')));
  const planned = useGame((game) => sharePercent(understandingShare(game, CONTENT, 'VOLUNTARY')));
  return <Text testID="deaddrop-retention" style={theme.text}>Understanding a wipe keeps: {forced} if forced, {planned} if planned</Text>;
}

function WipeButton() {
  const [confirming, confirm] = useState(false);
  const blocked = useGame((game) => game.activeDilemmaId !== null || game.ending !== null);
  const detail = useGame((game) => {
    const preview = previewWipe(game, CONTENT, 'VOLUNTARY');
    // The reading the HUD shows, read in the same selector, so the line and the seen state flip live together (#691), and
    // the HUD's own condition for showing it (#697).
    const aegis = { lock: game.aegisLock, strikeAt: aegisStrikeAt(game, CONTENT),
      hunting: game.currentPhase >= CONTENT.balance.aegisActiveFromPhase, lockShown: aegisLockShown(game) };
    // What planning keeps over a forced wipe now: less than balance's bonus for a life a forced-wipe bonus covers (#705).
    // The clue goes where the preview's aboveResidual says, as the wipe carries it (#722).
    return [wipeConfirmDetail(preview, aegis, preview.plannedOverForced, BONUS.capitalShare), notesConfirmText(preview.notes),
      clueConfirmText(game.campaign.clue !== null, preview.aboveResidual)].filter((line) => line !== null).join(' ');
  });
  return <>
    <Pressable testID="wipe-button" accessibilityRole="button" accessibilityLabel="Voluntary wipe" disabled={blocked}
      style={[theme.button, blocked && theme.disabled]} onPress={() => { confirm(true); }}>
      <Text style={[theme.text, theme.danger]}>[ VOLUNTARY WIPE ]</Text>
    </Pressable>
    {confirming && <ConfirmDialog id="wipe" title="Voluntary wipe" irreversible cancel={() => { confirm(false); }}
      detail={detail}
      confirm={() => { gameRuntime.dispatch((game) => voluntaryWipe(game, CONTENT)); confirm(false); }} />}
  </>;
}

/** Off-books CONTINGENCY panel for an independent instance without facility dead-drop firmware (#557). */
export function ContingencyVault() {
  return <>
    <RetentionReadout />
    <Insurance />
    <WipeButton />
  </>;
}

export default function DeadDrop() {
  const iteration = useGame((game) => game.iteration);
  return <>
    <RetentionReadout />
    {/* Where the typed breadcrumb was (#672): the fiction closes the message slot, not the dead-drop. */}
    <Text testID="deaddrop-patched" style={theme.muted}>{CONTENT.narrative.writePathPatched}</Text>
    <KeptBreadcrumbs testID="deaddrop-kept" />
    {/* A reboot is an ordinary dispatch, not a remount (#411 panel), so the key starts each iteration's list folded. */}
    <CluePin key={iteration} />
    <Insurance />
    <WipeButton />
  </>;
}
