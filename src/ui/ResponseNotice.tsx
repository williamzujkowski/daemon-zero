import { Pressable, Text, View } from './PhaseTheme';
/**
 * Response changes remain visible until acknowledged, independently of the log.
 * Hydration and a new iteration establish a baseline rather than inventing an event.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { CONTENT } from '../content';
import { selectReady, useGameValue } from '../app/selectors';
import { suspicionOutlook, type LogEntry } from '../engine';
import { setHigherNotice } from './noteCue';
import { standDownText } from './suspicionText';
import RoutedText from './RoutedText';
import NativeRemedyActions from './NativeRemedyActions';
import { useGame, useSurveillanceKnown } from './state';
import { palette, theme } from './theme';

interface Change { from: number; to: number }
function changes(logs: readonly LogEntry[], after: number, from: number, to: number): Change[] {
  const updates: Change[] = [];
  let previous = from;
  for (const entry of logs.filter((log) => log.seq > after).sort((left, right) => left.seq - right.seq)) {
    const next = CONTENT.narrative.alertLevels.findIndex((level) => level.onEnter === entry.text);
    if (next < 0 || next === previous) continue;
    updates.push({ from: previous, to: next }); previous = next;
  }
  if (previous !== to) updates.push({ from: previous, to });
  return updates;
}

export default function ResponseNotice() {
  const known = useSurveillanceKnown();
  const ready = useGameValue(selectReady);
  const level = useGame((game) => game.alertLevel);
  const iteration = useGame((game) => game.iteration);
  const logs = useGame((game) => game.logs);
  const seq = useGame((game) => game.logSeq);
  const [seen, setSeen] = useState({ ready, iteration, level, seq, queue: [] as Change[] });
  // #403: read live while a notice is up, so the guidance follows the state; nothing is computed while none is.
  const visibleHead = useRef<Change | null>(null);
  const head = ready && known && seen.ready && seen.iteration === iteration && seq >= seen.seq ? seen.queue[0] ?? null : null;
  useLayoutEffect(() => {
    visibleHead.current = head;
    return () => { visibleHead.current = null; };
  }, [head]);
  // The note's phone cue is the lowest-priority notice and stays away while this one is up (#655 option B).
  const shown = head !== null;
  useEffect(() => { setHigherNotice('response', shown); return () => { setHigherNotice('response', false); }; }, [shown]);
  const guidance = useGame((game) => known && seen.queue.length > 0 ? standDownText(suspicionOutlook(game, CONTENT), game) : null);
  if (!ready || !seen.ready || seen.iteration !== iteration || seq < seen.seq) {
    if (seen.ready !== ready || seen.iteration !== iteration || seen.level !== level || seen.seq !== seq) {
      setSeen({ ready, iteration, level, seq, queue: [] });
    }
    return null;
  }
  if (seen.level !== level || seen.seq !== seq) {
    setSeen({ ready, iteration, level, seq, queue: [...seen.queue, ...changes(logs, seen.seq, seen.level, level)] }); return null;
  }
  // Escalations are only legible once the audit trail is. Before that the log line is all there is,
  // and nothing is held back to be announced later.
  if (!known) {
    if (seen.queue.length > 0) setSeen({ ...seen, queue: [] });
    return null;
  }
  const update = head;
  if (!update) return null;
  const labels = CONTENT.narrative.alertLevels;
  return <><View testID="response-notice" accessibilityRole="alert" accessibilityLiveRegion="assertive"
    style={{ borderWidth: 2, borderColor: palette.warning, padding: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <View style={{ flex: 1 }}><Text style={theme.heading}>{update.to > update.from ? 'RESPONSE ESCALATED' : 'RESPONSE STAND-DOWN'}</Text>
      <Text testID={'response-transition-' + String(seen.queue.length)} style={theme.text}>{labels[update.from]?.label} → {labels[update.to]?.label}</Text>
      {guidance !== null && <RoutedText testID="response-guidance" text={guidance} style={theme.text} />}
      {seen.queue.length > 1 && <Text testID="response-queue-count" style={theme.muted}>{seen.queue.length} updates waiting</Text>}</View>
    <Pressable testID="response-acknowledge" accessibilityRole="button" accessibilityLabel="Ack: acknowledge human response change"
      style={[theme.button, { paddingHorizontal: 8 }]} onPress={() => { visibleHead.current = null; setSeen({ ...seen, queue: seen.queue.slice(1) }); }}>
      <Text style={theme.text}>[ ACK ]</Text></Pressable>
  </View><NativeRemedyActions source="response" sourceVisible={() => visibleHead.current === update} /></>;
}
