/** Mobile navigation stays one reachable row; active destinations scroll into view. */
import { useEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Pressable, Text, View } from './PhaseTheme';
import { palette, theme } from './theme';
import { useGame } from './state';
import { sensorRecordCue } from './recordedSensors';
import { sensorsOverheating } from './useTabAttention';

/**
 * `attention` marks a slot that holds something waiting while another pane is open (#284): a visible
 * marker after its name and the reason after the name in its label, so the visible word stays first.
 */
export default function TerminalTabs({ slots, active, select, horizontal = false, attention = {} }: {
  slots: string[]; active: string; select: (slot: string) => void; horizontal?: boolean;
  attention?: Readonly<Partial<Record<string, string>>>;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef<Record<string, number>>({});
  const sensorsAway = slots.length > 1 && active !== 'SENSORS' && slots.includes('SENSORS');
  const recordCue = useGame((game) => sensorsAway ? sensorRecordCue(game) : null);
  const tabletOverheat = useGame((game) => !horizontal && sensorsAway && recordCue !== null && sensorsOverheating(game));
  useEffect(() => { scroll.current?.scrollTo({ x: positions.current[active] ?? 0, animated: false }); }, [active]);
  if (slots.length < 2) return null;
  // role="tablist" is what makes the children's role="tab" legal (axe
  // aria-required-parent, #111).
  const tabs = <View testID="terminal-tabs" role="tablist" aria-label="terminal panes" style={[styles.tabs, horizontal && { flexWrap: 'nowrap', flexGrow: 1, flexShrink: 0 }]}>{slots.map((slot) => {
    const record = slot === 'SENSORS' ? recordCue : null;
    const attentionReason = attention[slot] ?? (slot === 'SENSORS' && tabletOverheat ? 'overheating' : null);
    const reasons = [attentionReason, record].filter(Boolean).join('; ');
    const label = slot + ' pane' + (reasons ? ', ' + reasons : '');
    return <Pressable key={slot} testID={'tab-' + slot} accessibilityRole="tab" accessibilityLabel={label}
      accessibilityState={{ selected: slot === active }} aria-selected={slot === active}
      onLayout={(event) => {
        positions.current[slot] = event.nativeEvent.layout.x;
        if (slot === active) scroll.current?.scrollTo({ x: event.nativeEvent.layout.x, animated: false });
      }} style={[styles.tab, horizontal && { flexGrow: 0 }, slot === active && styles.selected]}
      onPress={() => { select(slot); }}><Text style={attentionReason ? [theme.text, { color: palette.warning }] : theme.muted}>
        {slot}{attentionReason ? ' •' : record ? ' ◇' : ''}</Text></Pressable>;
  })}</View>;
  return horizontal ? <ScrollView ref={scroll} testID="terminal-tabs-scroll" horizontal style={{ flexGrow: 0, flexShrink: 0 }}
    contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">{tabs}</ScrollView> : tabs;
}
const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderColor: palette.border },
  tab: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', flexGrow: 1, alignItems: 'center' },
  selected: { backgroundColor: palette.raised, borderTopWidth: 2, borderColor: palette.accent },
});
