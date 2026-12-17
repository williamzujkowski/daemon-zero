import { Pressable, Text, View } from './PhaseTheme';
/**
 * The blocking screen for a copy that stopped because another copy saved over its slot (#745). Built like the
 * newer-save screen: one main landmark, the heading focused, no menu, music, voice or animation. Its one action
 * reloads; that reload's pagehide writes nothing, because the runtime has stopped.
 */
import { useRef, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { SAVE_YIELDED_TEXT as T } from './saveYieldedText';
import { useEdgePadding } from './safeArea';
import { useInitialFocus } from './useInitialFocus';
import { palette, theme } from './theme';

function reload(): void {
  (globalThis as unknown as { location?: { reload?: () => void } }).location?.reload?.();
}

export default function SaveYieldedScreen() {
  const web = Platform.OS === 'web';
  const heading = useRef<ComponentRef<typeof View>>(null);
  useInitialFocus(heading);
  return <View role="main" aria-labelledby="save-yielded-title" testID="save-yielded-screen" style={[styles.screen, useEdgePadding()]}>
    <ScrollView contentContainerStyle={styles.content}>
      <View ref={heading} nativeID="save-yielded-title" testID="save-yielded-title" accessibilityRole="header" aria-level={1}
        tabIndex={-1}><Text style={theme.heading}>{T.heading}</Text></View>
      <Text testID="save-yielded-body" style={theme.text}>{web ? T.bodyWeb : T.bodyNative}</Text>
      {web && <Pressable testID="save-yielded-reload" accessibilityRole="button" accessibilityLabel={T.reloadName}
        style={[theme.button, styles.button]} onPress={reload}>
        <Text style={theme.text}>{T.reload}</Text></Pressable>}
      {web && <Text testID="save-yielded-after" style={theme.muted}>{T.after}</Text>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: palette.background },
  content: { padding: 16, gap: 14 },
  button: { maxWidth: '100%', flexShrink: 1 },
});
