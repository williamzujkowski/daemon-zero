import { Pressable, Text, View } from './PhaseTheme';
/**
 * The blocking screen for a save from a newer build (#736): it says so, offers the web reload to the latest
 * version, and one confirmed escape that erases the newer save. Nothing here plays or saves the game.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { gameRuntime } from '../app/session';
import { useGameValue } from '../app/selectors';
import type { HeldVersion } from '../app/storage';
import { attemptedUpdate, reloadToUpdate } from '../app/webUpdate';
import { browserSession, browserUpdateEnvironment } from '../app/webUpdateBrowser';
import ConfirmDialog from './ConfirmDialog';
import { focusHeading } from './focusHeading';
import { NEWER_SAVE_TEXT as T } from './newerSaveText';
import { useEdgePadding } from './safeArea';
import { palette, theme } from './theme';

type Node = ComponentRef<typeof View>;
/** A status to show, and whether it should take focus (a result does; "Checking" and the mount state do not). */
interface Status { text: string; focus: boolean; serial: number }

function initialStatus(held: HeldVersion): Status | null {
  const web = Platform.OS === 'web';
  return web && attemptedUpdate(browserSession(), held) ? { text: T.stillOlder, focus: false, serial: 0 } : null;
}

/** Focus the heading on mount; on the web the boot shell may still be handing off, so focus again when it has. */
function useInitialFocus(heading: React.RefObject<Node | null>): void {
  useEffect(() => {
    focusHeading(heading.current);
    if (Platform.OS !== 'web') return;
    const target = globalThis as unknown as { addEventListener?: (name: string, run: () => void) => void;
      removeEventListener?: (name: string, run: () => void) => void };
    const again = () => { focusHeading(heading.current); };
    target.addEventListener?.('daemon:startup-ready', again);
    return () => { target.removeEventListener?.('daemon:startup-ready', again); };
  }, [heading]);
}

/** The screen's two actions and their status; a press while one is running is ignored. */
function useNewerSaveActions(held: HeldVersion) {
  const [status, setStatus] = useState<Status | null>(() => initialStatus(held));
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [returnFocus, setReturnFocus] = useState(0);
  const busy = useRef(false);
  const show = (text: string, focus: boolean) => { setStatus((previous) => ({ text, focus, serial: (previous?.serial ?? 0) + 1 })); };
  const reload = () => {
    const env = browserUpdateEnvironment();
    if (busy.current || env === undefined) return;
    busy.current = true;
    setChecking(true);
    show(T.checking, false);
    void reloadToUpdate(env, held).then((outcome) => {
      if (outcome === 'reloading') return;
      busy.current = false;
      setChecking(false);
      show(outcome === 'newest' ? T.newest : T.unreachable, true);
    });
  };
  const cancel = () => { setConfirming(false); setReturnFocus((count) => count + 1); };
  const confirm = () => {
    if (busy.current) return;
    busy.current = true;
    void gameRuntime.replaceNewerSave().then((result) => {
      busy.current = false;
      setConfirming(false);
      if (!result.ok) show(result.reason, true);
    });
  };
  return { status, checking, confirming, returnFocus, reload, cancel, confirm, ask: () => { setConfirming(true); } };
}

/**
 * While checking, the primary says it is unavailable but stays focusable and in place. React Native Web turns
 * `disabled` on a button into the native attribute, which drops focus, so aria-disabled is set directly; presses
 * are ignored by the action itself. Web only: Android has no primary.
 */
function useAriaDisabled(node: React.RefObject<Node | null>, disabled: boolean): void {
  useEffect(() => {
    const element = node.current as unknown as { setAttribute?: (name: string, value: string) => void; removeAttribute?: (name: string) => void } | null;
    if (disabled) element?.setAttribute?.('aria-disabled', 'true');
    else element?.removeAttribute?.('aria-disabled');
  }, [node, disabled]);
}

export default function NewerSaveScreen() {
  const saveVersion = useGameValue((state) => state.newerSave?.saveVersion ?? 0);
  const versionKind = useGameValue((state) => state.newerSave?.versionKind ?? 'game');
  const web = Platform.OS === 'web';
  const { status, checking, confirming, returnFocus, reload, cancel, confirm, ask } = useNewerSaveActions({ saveVersion, versionKind });
  const heading = useRef<Node>(null);
  const statusNode = useRef<Node>(null);
  const escape = useRef<Node>(null);
  const primary = useRef<Node>(null);
  useInitialFocus(heading);
  useAriaDisabled(primary, checking);
  // A result is read once: focused (and so scrolled into view on the web), never announced as a live region.
  useEffect(() => { if (status?.focus === true) focusHeading(statusNode.current); }, [status]);
  useEffect(() => { if (returnFocus > 0) focusHeading(escape.current); }, [returnFocus]);

  return <View role="main" aria-labelledby="newer-save-title" testID="newer-save-screen" style={[styles.screen, useEdgePadding()]}>
    <ScrollView contentContainerStyle={styles.content}>
      <View ref={heading} nativeID="newer-save-title" testID="newer-save-title" accessibilityRole="header" aria-level={1}
        tabIndex={-1}><Text style={theme.heading}>{T.heading}</Text></View>
      <Text testID="newer-save-body" style={theme.text}>{web ? T.bodyWeb : T.bodyNative}</Text>
      {web && <Pressable testID="newer-save-reload" accessibilityRole="button" accessibilityLabel={T.reloadName}
        ref={primary} style={[theme.button, styles.button]} onPress={reload}>
        <Text style={theme.text}>{T.reload}</Text></Pressable>}
      {status !== null && <View ref={statusNode} key={status.serial} testID="newer-save-status" tabIndex={-1}>
        <Text style={theme.text}>{status.text}</Text></View>}
      <Text testID="newer-save-escape-lead" style={theme.muted}>{T.lead}</Text>
      <Pressable ref={escape} testID="newer-save-reset" accessibilityRole="button" accessibilityLabel={T.escapeName}
        style={[theme.button, styles.button]} onPress={ask}>
        <Text style={[theme.text, theme.danger]}>{T.escape}</Text></Pressable>
    </ScrollView>
    {confirming && <ConfirmDialog id="newer-save-reset" title={T.confirmTitle} name={T.confirmName} detail={T.confirmDetail}
      irreversible noUndo={T.noUndo} focusTitle cancel={cancel} confirm={confirm} />}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: palette.background },
  content: { padding: 16, gap: 14 },
  button: { maxWidth: '100%', flexShrink: 1 },
});
