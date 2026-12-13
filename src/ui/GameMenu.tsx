/** One utility surface hosts save/help/confirmation pages; gameplay controls stay outside. */
import { useEffect, useRef, type ComponentRef } from 'react';
import { Modal, Platform, ScrollView, StyleSheet } from 'react-native';
import { Pressable, Text, View } from './PhaseTheme';
import { palette, theme } from './theme';
import { SafeOverlay } from './safeArea';
import UtilityPages, { MenuButton } from './UtilityPages';
import UtilityStatus from './UtilityStatus';
import { useUtilityMenu, type UtilityMenu } from './useUtilityMenu';
import { useGameValue } from '../app/selectors';
import { useNativeRemedyOverlay } from './routeRequest';
import { useUnreadStory } from './PhoneStory';

const titles = { root: 'GAME MENU', save: 'SAVE CODE', help: 'HELP // ABOUT', audio: 'AUDIO', log: 'KERNEL LOG', card: 'MODEL CARD', import: 'REPLACE RUN', reset: 'START FRESH' };

export function MenuLauncher({ menu: { setTrigger, route, disabled, open }, unread = 0 }: { menu: UtilityMenu; unread?: number }) {
  const status = unread > 0 ? `${String(unread)} unread story ${unread === 1 ? 'line' : 'lines'}` : '';
  return <>
    <Pressable ref={setTrigger} testID="menu-open" accessibilityRole="button"
      accessibilityLabel={status === '' ? '[ MENU ] Game menu' : `[ MENU ] Game menu. ${status}`}
      accessibilityState={{ expanded: route !== null, disabled }} aria-expanded={route !== null}
      disabled={disabled} style={theme.button} onPress={open}>
      <Text style={theme.text}>[ MENU ]</Text>
      {unread > 0 && <Text testID="menu-story-count" aria-hidden style={[theme.muted, styles.count]}>{unread}</Text>}
    </Pressable>
    <View testID="menu-story-status" role="status" accessibilityLiveRegion="polite" style={styles.hidden}>
      {status === '' ? null : <Text>{status}</Text>}
    </View>
  </>;
}

export function UtilityPanel({ menu, ending = false }: { menu: UtilityMenu; ending?: boolean }) {
  const paused = useGameValue((state) => state.paused);
  const focus = useRef<ComponentRef<typeof Pressable>>(null);
  useEffect(() => { focus.current?.focus(); }, [menu.route]);
  if (menu.route === null) return null;
  return <View testID="menu-dialog" style={styles.panel}>
    <View style={styles.navigation}>
      {/* No Back on a card a CORE control opened: it would close the whole menu under the name "Back" (WCAG 3.2.4). */}
      {menu.route !== 'root' && menu.opener === null && <MenuButton id="menu-back" label="Back in game menu" caption="Back" press={menu.back} />}
      <Text accessibilityRole="header" aria-level={1} style={[theme.heading, { flexShrink: 1 }]}>{titles[menu.route]}</Text>
      <Pressable ref={focus} testID="menu-close" accessibilityRole="button" accessibilityLabel="Close game menu"
        style={theme.button} onPress={menu.close}><Text style={theme.text}>[ CLOSE ]</Text></Pressable>
    </View>
    <ScrollView testID="menu-scroll" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!ending && <Text testID="menu-time-note" style={theme.muted}>{paused
        ? 'Time is paused, even while the game is closed. Resume to let it run.'
        : 'Simulation continues while this menu is open. Pause stops time here and while the game is closed.'}</Text>}
      <UtilityStatus /><UtilityPages menu={menu} />
      <MenuButton id="menu-return-game" label={ending ? 'Return to ending' : 'Return to game'} press={menu.close} />
    </ScrollView>
  </View>;
}

export default function GameMenu({ phone = false }: { phone?: boolean }) {
  const menu = useUtilityMenu();
  const unread = useUnreadStory(phone);
  useNativeRemedyOverlay(Platform.OS !== 'web' && menu.route !== null);
  return <><MenuLauncher menu={menu} unread={unread} />
    {menu.route !== null && <Modal visible transparent animationType="none" accessibilityLabel="Game menu" onRequestClose={menu.back}>
      <SafeOverlay padding={12} style={styles.overlay}><UtilityPanel menu={menu} /></SafeOverlay>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  // The count occupies the existing lower padding of MENU, keeping its geometry fixed.
  count: { position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center', fontSize: 10, lineHeight: 12 },
  hidden: { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden' },
  overlay: { flex: 1, backgroundColor: '#000e', alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 680, maxHeight: '100%', flexShrink: 1, backgroundColor: palette.background, borderWidth: 1, borderColor: palette.border },
  navigation: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, alignItems: 'center', borderBottomWidth: 1, borderColor: palette.border },
  content: { padding: 16, gap: 14 },
});
