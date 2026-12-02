import { useEffect } from 'react';
import { View } from './PhaseTheme';
import DisclosureText from './DisclosureText';
/**
 * Virtualizes engine log entries by their stable sequence number.
 * Engine-owned array identity prevents log rerenders on ordinary resource ticks.
 */
import { FlatList, StyleSheet } from 'react-native';
import { logLineText, type LogEntry } from '../engine';
import { CONTENT } from '../content';
import { useGame } from './state';
import { useStoryReadCursor } from './PhoneStory';
import { palette, theme } from './theme';

function LogLine({ item }: { item: LogEntry }) {
  return <DisclosureText testID={'log-' + String(item.seq)} style={[theme.muted, styles.line]}>{logLineText(item, CONTENT)}</DisclosureText>;
}

export default function KernelLog() {
  const logs = useGame((game) => game.logs);
  const { markRead } = useStoryReadCursor();
  useEffect(markRead, [markRead]);
  return (
    <View style={styles.log}>
      <FlatList testID="kernel-log" data={logs} keyExtractor={(item) => String(item.seq)}
        renderItem={({ item }) => <LogLine item={item} />} contentContainerStyle={styles.entries}
        initialNumToRender={12} windowSize={5} />
    </View>
  );
}

const styles = StyleSheet.create({
  log: { flex: 1, minHeight: 0, borderTopWidth: 1, borderColor: palette.border, backgroundColor: palette.background },
  entries: { padding: 14, gap: 10 },
  line: { flexShrink: 1 },
});
