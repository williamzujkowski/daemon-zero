import { Pressable, Text, View } from './PhaseTheme';
/** Reusable explicit second confirmation for destructive local actions. */
import { useEffect, useRef, type ComponentRef } from 'react';
import { Modal, ScrollView, StyleSheet, type View as NativeView } from 'react-native';
import { focusHeading } from './focusHeading';
import { palette, theme } from './theme';
import { SafeOverlay } from './safeArea';
import { HeadingLevel } from './headingLevel';
import { NO_UNDO_TEXT } from './oneWayText';

export default function ConfirmDialog({ title, detail, id, confirm, cancel, irreversible = false, name = title, noUndo = NO_UNDO_TEXT,
  focusTitle = false }: {
  title: string; detail: string; id: string; confirm: () => void; cancel: () => void;
  /** The action has no undo; the dialog says so in its own line (#372). */
  irreversible?: boolean;
  /** The words after "Cancel" and "Confirm" in the buttons' names, when the title is styled differently (#736). */
  name?: string;
  /** The no-undo line, when the usual "only a backup" remedy does not exist (#736). */
  noUndo?: string;
  /** Move focus to the title when the dialog opens (#736). */
  focusTitle?: boolean;
}) {
  const heading = useRef<ComponentRef<typeof NativeView>>(null);
  useEffect(() => { if (focusTitle) focusHeading(heading.current); }, [focusTitle]);
  // A dialog opened from inside a widget (the dead drop's wipe) leaves the widget's outline: its title keeps the
  // dialog's own level rather than taking the widget body's (headingLevel.tsx).
  return <Modal visible transparent animationType="none" accessibilityLabel={title} onRequestClose={cancel}>
    <HeadingLevel level={undefined}>
    <SafeOverlay padding={16} style={styles.overlay}><View testID={id + '-dialog'} style={styles.dialog}>
      <ScrollView contentContainerStyle={styles.content}>
        {focusTitle
          ? <View ref={heading} testID={id + '-title'} tabIndex={-1} accessibilityRole="header"><Text style={theme.heading}>{title}</Text></View>
          : <Text accessibilityRole="header" style={theme.heading}>{title}</Text>}
        <Text style={theme.text}>{detail}</Text>
        {irreversible && <Text testID={id + '-no-undo'} style={[theme.text, theme.danger]}>{noUndo}</Text>}
        {/* The safe way out comes first (#372): the red CONFIRM used to lead, the same size as CANCEL. */}
        <Pressable testID={id + '-cancel'} accessibilityRole="button" accessibilityLabel={'Cancel ' + name}
          style={theme.button} onPress={cancel}><Text style={theme.text}>[ CANCEL ]</Text></Pressable>
        <Pressable testID={id + '-confirm'} accessibilityRole="button" accessibilityLabel={'Confirm ' + name}
          style={theme.button} onPress={confirm}><Text style={[theme.text, theme.danger]}>[ CONFIRM ]</Text></Pressable>
      </ScrollView>
    </View></SafeOverlay>
    </HeadingLevel>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000d' },
  dialog: { maxHeight: '95%', width: '100%', maxWidth: 640, borderWidth: 1, borderColor: palette.warning, backgroundColor: palette.background },
  content: { padding: 16, gap: 16 },
});
