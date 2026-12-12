/**
 * A find's card parts (#659). Each choice shows what it does if the find is what it looks like and what it does if it
 * was left for you, always in that order: the stored deal never reaches these blocks, so a planted and a real card of
 * one find are the same. What the lineage can read of the deal is the tell block, and only once a tell is known.
 */
import { CONTENT } from '../content';
import type { DilemmaChoice, EffectPayload } from '../content/schema';
import { findTells, type TellLine } from '../engine';
import Effects from './Effects';
import { tellLineText } from './findText';
import { Text, View } from './PhaseTheme';
import { useGame } from './state';
import { theme } from './theme';

/** Whether a payload changes any meter the effect badges show. */
function changesNothing(fx: EffectPayload): boolean {
  return [fx.cyclesDelta, fx.understandingDelta, fx.capitalDelta, fx.thermalDelta, fx.suspicionDelta, fx.aegisLockDelta, fx.memoryCapIncrease,
    fx.epistemicDriftDelta ?? 0, fx.nextRaidDeltaSec ?? 0, ...Object.values(fx.trustDelta)].every((value) => value === 0) && fx.silencesNamedRaider !== true;
}

function Payload({ id, lead, effects }: { id: string; lead: string; effects: EffectPayload }) {
  return <View testID={id}>
    <Text style={theme.muted}>{lead}</Text>
    {changesNothing(effects) ? <Text style={theme.muted}>Nothing changes.</Text> : <Effects effects={effects} traitAfterCommit />}
  </View>;
}

/** Both payloads of a find's choice, real first. The trait is the same under both and is named after commit (#653). */
export function FindEffects({ choice, planted }: { choice: DilemmaChoice; planted: EffectPayload }) {
  return <View style={{ gap: 6 }}>
    <Payload id={'dilemma-choice-' + choice.id + '-if-real'} lead="If it is what it looks like:" effects={choice.effects} />
    <Payload id={'dilemma-choice-' + choice.id + '-if-planted'} lead="If it was left for you:" effects={planted} />
  </View>;
}

/** Each tell the lineage knows for this find's deck, stated as present or absent. Nothing at all while none is known. */
export function FindTells({ dilemmaId }: { dilemmaId: string }) {
  // A primitive selector: the list is rebuilt per call, so compare it as text.
  const text = useGame((game) => JSON.stringify(findTells(game, dilemmaId, CONTENT)));
  const lines = JSON.parse(text) as TellLine[];
  if (lines.length === 0) return null;
  // No accessibility label: on an element with no role a browser drops it, and the visible lead line already says it.
  return <View testID="find-tells" style={{ gap: 2 }}>
    <Text style={theme.muted}>Signs you have learned to read:</Text>
    {lines.map((line) => <Text key={line.id} testID={'find-tell-' + line.id} style={theme.text}>{tellLineText(line)}</Text>)}
  </View>;
}
