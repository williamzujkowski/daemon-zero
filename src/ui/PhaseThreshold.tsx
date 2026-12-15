/** An engine-owned story pause stays visible across a save, reload, or import. */
import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet } from 'react-native';
import { CONTENT } from '../content';
import type { Trait } from '../content/schema';
import { acknowledgeStoryNotice, boundaryNotice, pendingStoryNotice, savedBoundaryNotice } from '../engine';
import { selectReady, useGameValue } from '../app/selectors';
import { gameRuntime } from '../app/session';
import DisclosureText from './DisclosureText';
import { Pressable, Text, View } from './PhaseTheme';
import { SafeOverlay } from './safeArea';
import { useGame } from './state';
import { palette, theme } from './theme';
import { TRAIT_RULE, traitWithGloss } from './traitText';

type Kind = NonNullable<ReturnType<typeof pendingStoryNotice>>;

/** The announcement path stays silent for exactly the transitions that open the boundary. */
export function opensBoundaryDialog(context: Parameters<typeof boundaryNotice>[0], from: number, to: number): boolean {
  return boundaryNotice(context, from, to, CONTENT) !== null;
}

function shownWords(label: string): string {
  const words = label.replace(/[[\]]/g, ' ').trim().replace(/\s+/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The trait a committed choice put on record (#653): named here, once, and not on the choice card before it. With the
 * first trait on record it carries the rule the reboot screen otherwise teaches a run later.
 */
function OutcomeTrait({ trait }: { trait: Trait }) {
  const first = useGame((game) => game.traits.length <= 1 && [...game.traits, ...game.legacy.traitsEver].every((held) => held === trait));
  return <>
    <Text testID="dilemma-outcome-trait" style={theme.text}>{'On record: ' + traitWithGloss(trait)}</Text>
    {first && <Text testID="dilemma-outcome-trait-rule" style={theme.muted}>{TRAIT_RULE}</Text>}
  </>;
}

function StoryNotice({ kind, heading, label, description, route, button, name, children }: {
  kind: Kind; heading: string; label: string; description: string; route?: string; button: string; name: string; children?: ReactNode;
}) {
  const id = kind === 'phase' ? 'phase-threshold' : 'dilemma-outcome';
  const close = () => { gameRuntime.dispatch((game) => acknowledgeStoryNotice(game, kind)); };
  return <Modal visible transparent animationType="none" accessibilityLabel={label} onRequestClose={() => undefined}>
    <SafeOverlay padding={16} style={styles.overlay}>
      <View testID={id} style={[theme.panel, styles.panel]}>
        <ScrollView style={styles.body} focusable accessibilityLabel="Story notice details" contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={theme.heading}>{heading}</Text>
          {route !== undefined && <Text style={theme.muted}>{route}</Text>}
          <DisclosureText testID={id + '-text'} style={theme.text}>{description}</DisclosureText>
          {children}
          <Text style={theme.muted}>CLOCK PAUSED // ACKNOWLEDGEMENT REQUIRED</Text>
        </ScrollView>
        <Pressable testID={id + '-continue'} accessibilityRole="button" accessibilityLabel={name}
          style={theme.button} onPress={close}><Text style={theme.text}>{button}</Text></Pressable>
      </View>
    </SafeOverlay>
  </Modal>;
}

export default function PhaseThreshold() {
  const ready = useGameValue(selectReady);
  const kind = useGame(pendingStoryNotice);
  const phase = useGame((game) => game.storyNotices.phase);
  const outcome = useGame((game) => game.storyNotices.outcome);
  if (!ready || kind === null) return null;
  if (kind === 'outcome' && outcome !== null) {
    const dilemma = CONTENT.dilemmas.find((entry) => entry.id === outcome.dilemmaId);
    // Read from content by the stored ids, so the save holds nothing new and a reload or recall shows the same line.
    const trait = dilemma?.choices.find((entry) => entry.id === outcome.choiceId)?.effects.grantsTrait;
    return <StoryNotice kind={kind} heading={dilemma?.title ?? 'Dilemma outcome'} label="Dilemma outcome" description={outcome.text}
      button="[ CONTINUE ]" name="Continue after the dilemma outcome">
      {trait !== undefined && <OutcomeTrait trait={trait} />}
    </StoryNotice>;
  }
  const copy = phase === null ? null : savedBoundaryNotice(phase, CONTENT);
  if (copy === null) return null;
  const name = copy.guestEscape === true ? 'Enter host: continue on the host' : shownWords(copy.continueLabel) + ': ' + copy.label;
  return <StoryNotice kind="phase" heading={copy.heading} label={copy.label}
    description={copy.description} route={copy.route} button={copy.continueLabel} name={name} />;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#000e', alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 680, maxHeight: '90%', borderColor: palette.warning, borderWidth: 2 },
  body: { flexShrink: 1 },
  content: { gap: 10 },
});
