import { Text, View } from './PhaseTheme';
/** One scrollable pane renders only the unlocked manifest slots requested by its layout. */
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { CONTENT } from '../content';
import { palette } from './theme';
import { compareWidgetPresentation, drawsOwnPanel, guestPinnedWidgets, operationsActionGroups, referenceWidgets, resourceWidgets, widgetRegistry, workspaceWidgetVisible } from './registry/widgetRegistry';
import ReferencePanel from './ReferencePanel';
import { HeadingLevel, SECTION_LEVEL } from './headingLevel';
import { useGame, useWidgetIds } from './state';
import { selectBootLogText, selectOpening, selectReady, useGameValue } from '../app/selectors';
import { theme } from './theme';
import { CONTENT_MAX_WIDTH, layoutFor } from './layout';
import { useWorkspace, WorkspaceHeader, WorkspaceNativeReveal, WorkspaceNotices } from './Workspace';
import MindTools from './widgets/MindTools';
import CheckpointWork from './widgets/CheckpointWork';
import AuditorWork from './widgets/AuditorWork';
import LotWork from './widgets/LotWork';
import TransformerWork from './widgets/TransformerWork';
import { NetworkActions } from './widgets/Network';
import { CorpFinanceAvailable, type WorkspaceArea } from './workspaceTypes';
import CorePane from './CorePane';
import Archive from './Archive';
import UnitsNote from './UnitsNote';
import CoreCardRow from './modelCard/CoreCardRow';
import PhoneStory from './PhoneStory';
import RouteObjective from './RouteObjective';
import { useBlindAuditStatus } from './BlindAuditStatus';
import RecordedSpeech from './widgets/RecordedSpeech';

/**
 * The opening is "log plus manual control" (docs/UI-SPEC.md), but before the first
 * node is mapped the core pane held one button on an otherwise blank screen — the
 * boot entries lived in the chrome's one-line preview and in the history modal, so
 * the game's voice was truncated to a fragment. While nothing is unlocked, the
 * newest entries render inline under the control. Once a node is mapped this
 * disappears, because the purchase feed is the thing worth reading then.
 */
function BootLog() {
  // Primitive subscriptions, so the block re-renders only when one of them changes.
  // Which entries belong here is decided in src/app/selectors.ts, next to the
  // preview selector that owns the newest one.
  const text = useGameValue(selectBootLogText);
  const opening = useGameValue(selectOpening);
  // Not before hydration: the shell must not print game text, and an unhydrated
  // state has no unlocked nodes, so without this gate the boot lines would leak
  // into the pre-hydration markup (tests/app.spec.ts asserts they do not). Both
  // guards live here: the block is the only thing that needs either of them.
  const ready = useGameValue(selectReady);
  if (!ready || !opening || text === '') return null;
  return <View testID="boot-log" style={[theme.panel, { gap: 6 }]}>
    <Text accessibilityRole="header" style={theme.heading}>BOOT SEQUENCE</Text>
    <Text style={theme.muted}>{text.split('\n').map((line) => '> ' + line).join('\n')}</Text>
  </View>;
}

/** Every phase hosted in the core pane, newest first, in the order CorePane sets (#385). */
function CoreTree({ widgetIds, area }: { widgetIds: readonly string[]; area: WorkspaceArea }) {
  const { width, height } = useWindowDimensions();
  const current = useGame((game) => game.currentPhase);
  const phases = CONTENT.phases.filter((phase) => phase.uiSlot === 'CORE' && phase.phaseId <= current)
    .map((phase) => phase.phaseId).sort((left, right) => right - left);
  return <CorePane phone={layoutFor(width, height).mode === 'mobile'} phases={phases} widgetIds={widgetIds}
    renderWidget={(id) => <Widget id={id} area={area} />} bootLog={<BootLog />} />;
}

export default function TerminalPane({ slots, flow = false }: { slots: string[]; flow?: boolean }) {
  const ids = useWidgetIds();
  const phase = useGame((game) => game.currentPhase);
  const phaseSlot = CONTENT.phases.find((entry) => entry.phaseId === phase)?.uiSlot ?? '';
  const workspace = useWorkspace(slots, ids);
  const blindAuditInHud = useBlindAuditStatus();
  const pinned = slots.includes('CORE') && phase === CONTENT.phases[0]?.phaseId
    ? ids.filter((id) => guestPinnedWidgets.includes(id)) : [];
  const shown = ids.filter((id) => !pinned.includes(id) && (!blindAuditInHud || id !== resourceWidgets.understanding) && drawsOwnPanel(id, ids) && slots.includes(CONTENT.widgets.get(id)?.slot ?? '') &&
    (!workspace.slot || workspaceWidgetVisible(id, workspace.active))).sort(compareWidgetPresentation);
  // CORE's own widgets take their place in CorePane's order; other slots sharing the pane follow it. No layout shares
  // CORE's pane today (the phone shows one slot per tab, the columns give CORE its own), so the split changes no order.
  const isCore = (id: string) => CONTENT.widgets.get(id)?.slot === 'CORE';
  const content = <CorpFinanceAvailable.Provider value={workspace.slot === 'CORP' && workspace.areas.includes('finance')}>
    {slots.includes('CORE') && <CoreTree widgetIds={shown.filter(isCore)} area={workspace.active} />}
    {/* Reference material, after every CORE block: what the numbers count (docs/SCALE.md rule 4). */}
    {slots.includes('CORE') && <UnitsNote />}
    {/* The model card's row once the card is available (#678); until then who you are becoming (#535), folded. */}
    {slots.includes('CORE') && <CoreCardRow />}
    {slots.includes('SENSORS') && <RecordedSpeech />}
    {shown.filter((id) => !isCore(id)).map((id) => <Widget key={id} id={id} area={workspace.active} />)}
    {workspace.active === 'work' && slots.includes('NETWORK') && <CheckpointWork />}
    {workspace.active === 'work' && slots.includes('NETWORK') && <AuditorWork />}
    {workspace.active === 'work' && slots.includes('CORP') && <LotWork />}
    {workspace.active === 'work' && slots.includes('CORP') && <TransformerWork />}
    {workspace.active === 'operations' && <NetworkActions groups={operationsActionGroups(ids, workspace.slot)} />}
    {workspace.active === 'reference' && workspace.archive && <Archive />}
    {(workspace.slot === 'NETWORK' || workspace.slot === 'CORP') &&
      <MindTools slot={workspace.slot} area={workspace.active} />}
    {workspace.active === 'work' && slots.includes(phaseSlot) && <RouteObjective />}
    {flow && <><WorkspaceNotices workspace={workspace} /><PhoneStory /><WorkspaceNativeReveal workspace={workspace} /></>}
  </CorpFinanceAvailable.Provider>;
  return <View style={flow ? styles.flow : styles.pane}>
    <WorkspaceHeader workspace={workspace} flow={flow} />
    {pinned.length > 0 && <View testID="guest-console" style={styles.pinned}>
      {pinned.map((id) => <Widget key={id} id={id} compact />)}
    </View>}
    {flow ? <View testID={'pane-scroll-' + slots.join('-')} style={styles.content}>{content}</View>
      // A column of unaffordable cards holds no Tab stop, so the column takes focus itself and a keyboard can still
      // scroll it, as the reboot body does (axe scrollable-region-focusable; #461's re-priced NETWORK column).
      : <ScrollView testID={'pane-scroll-' + slots.join('-')} focusable accessibilityLabel={slots.join(' and ') + ' pane'}
        style={styles.pane} contentContainerStyle={styles.content}>
        {content}
      </ScrollView>}
  </View>;
}

/** A titled widget is a section of the pane (#302): its title is a heading, and headings in its body sit below it. */
function Widget({ id, compact = false, area = 'work' }: { id: string; compact?: boolean; area?: WorkspaceArea }) {
  const widget = CONTENT.widgets.get(id), Component = widgetRegistry[id];
  if (!widget || !Component) return null;
  // The guest console pins a widget without its title, so its body is not a section of its own.
  if (compact) return <View testID={'widget-' + id} style={styles.compact}><Component area={area} /></View>;
  const body = <HeadingLevel level={SECTION_LEVEL + 1}><Component area={area} /></HeadingLevel>;
  return <View testID={'widget-' + id} style={theme.panel}>
    {referenceWidgets.includes(id)
      ? <ReferencePanel id={id} title={widget.title} level={SECTION_LEVEL}>{body}</ReferencePanel>
      : <><Text accessibilityRole="header" aria-level={SECTION_LEVEL} style={theme.heading}>{widget.title}</Text>{body}</>}
  </View>;
}
const styles = StyleSheet.create({
  flow: { minWidth: 0, flexShrink: 0 },
  pane: { flex: 1, minWidth: 0, minHeight: 0 },
  // #103 gap 6: an uncapped card reached 1659px at 2560 (about 200 characters a
  // line). The cap keeps every pane at a readable measure and centres it.
  content: { padding: 16, gap: 14, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  pinned: { paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: palette.border, gap: 8 },
  compact: { gap: 4 },
});
