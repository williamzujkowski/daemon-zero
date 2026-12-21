/** Workspace navigation and pending signals precede content; mobile scrolls them in one flow. */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { AccessibilityInfo } from 'react-native';
import { NativeRemedyScroll, nativeControlStillValid, nativeRemedyStillValid } from './NativeRemedyActions';
import { CONTENT } from '../content';
import { hostileView, raidView, retiredWidgets, wildEncounterView } from '../engine';
import { Pressable, Text, View } from './PhaseTheme';
import { ARCHIVE_SLOT, workspaceAreas } from './registry/widgetRegistry';
import { useGame, useSurveillanceKnown } from './state';
import { areaTitles, type WorkspaceArea } from './workspaceTypes';
import { theme } from './theme';
import { cancelNativeRemedy, isCurrentNativeRemedy, requestRoute, takeAreaRoute, useRouteRequests } from './routeRequest';

const WorkspaceMemory = createContext<Map<string, WorkspaceArea> | null>(null);

/** A restore remounts this provider; the current phase and iteration bound its session memory. */
export function WorkspaceMemoryProvider({ children }: PropsWithChildren) {
  const phase = useGame((game) => game.currentPhase);
  const iteration = useGame((game) => game.iteration);
  const ids = useGame((game) => game.unlockedWidgets);
  const known = useSurveillanceKnown();
  const archive = useGame((game) => retiredWidgets(game, CONTENT).length > 0);
  const remembered = useMemo(() => {
    // Each phase or iteration starts with a fresh map. Other renders retain it.
    return { phase, iteration, areas: new Map<string, WorkspaceArea>() };
  }, [phase, iteration]).areas;
  useEffect(() => {
    const currentSlot = CONTENT.phases.find((entry) => entry.phaseId === phase)?.uiSlot;
    for (const [slot, area] of remembered) {
      if (!workspaceAreas(ids, slot, known && slot === currentSlot, archive && slot === ARCHIVE_SLOT).includes(area)) {
        remembered.delete(slot);
      }
    }
  }, [archive, ids, known, phase, remembered]);
  return <WorkspaceMemory.Provider value={remembered}>{children}</WorkspaceMemory.Provider>;
}

export function useWorkspace(slots: string[], ids: readonly string[]) {
  const phase = useGame((game) => game.currentPhase);
  const iteration = useGame((game) => game.iteration);
  const known = useSurveillanceKnown();
  const remembered = useContext(WorkspaceMemory);
  const slot = slots.find((entry) => entry === 'NETWORK' || entry === 'CORP');
  const tools = known && slot !== undefined && CONTENT.phases.find((entry) => entry.phaseId === phase)?.uiSlot === slot;
  // The Archive sits with the other reference panels (subnet, cluster, mail) under NETWORK's REFERENCE area (#447).
  const archive = useGame((game) => slot === ARCHIVE_SLOT && retiredWidgets(game, CONTENT).length > 0);
  const areas = workspaceAreas(ids, slot, tools, archive);
  const manual = slot === undefined ? undefined : remembered?.get(slot);
  const defaultArea = manual !== undefined && areas.includes(manual) ? manual : 'work';
  const validRoute = () => {
    const route = takeAreaRoute(slot);
    return route !== null && areas.includes(route.area)
      && (route.nativeRemedy === undefined || nativeRemedyStillValid(route)) ? route : null;
  };
  const [arrived] = useState(validRoute);
  const [selection, select] = useState({ slot, phase, iteration, area: arrived?.area ?? defaultArea });
  const [focusRoute, setFocusRoute] = useState(arrived);
  if (selection.slot !== slot || selection.phase !== phase || selection.iteration !== iteration) {
    const routed = validRoute();
    select({ slot, phase, iteration, area: routed?.area ?? defaultArea });
    setFocusRoute(routed);
  } else if (selection.area !== 'work' && !areas.includes(selection.area)) {
    select({ slot, phase, iteration, area: 'work' });
    setFocusRoute(null);
  }
  const active = areas.includes(selection.area) ? selection.area : 'work';
  useRouteRequests(() => {
    const route = validRoute();
    if (route !== null) { select({ slot, phase, iteration, area: route.area }); setFocusRoute(route); }
  });
  const focused = useCallback(() => { setFocusRoute(null); }, [setFocusRoute]);
  return { slot, tools, archive, areas, active, focusRoute, focused,
    select: (area: WorkspaceArea) => {
      cancelNativeRemedy();
      if (slot !== undefined) remembered?.set(slot, area);
      select({ slot, phase, iteration, area });
    } };
}

/**
 * A hostile mind pressing this instance (#491) waits in SWARM, which the player may not have open: one button takes them
 * there. Not a live region; the arrival is logged. In the columns it sits under the area tabs; on the phone it closes
 * the pane's flow (WorkspaceNotices), so it never pushes the first work card below the fold under the alert band
 * (the t-three-banners transition, #353) and never joins the pinned HUD. ANSWER is a route (routeRequest.ts, #369): the
 * workspace selects SWARM and focuses its tab, so the phone's deep scroll moves to the tab with the hostile card under it
 * instead of keeping the offset of the content the notice closed.
 */
function HostileNotice({ slot }: { slot: string }) {
  const title = useGame((game) => hostileView(game, CONTENT)?.title ?? null);
  if (title === null) return null;
  return <Pressable testID="hostile-notice" accessibilityRole="button" accessibilityLabel={'HOSTILE // ' + title + ' [ ANSWER ] - answer this hostile mind in SWARM'}
    style={theme.button} onPress={() => { requestRoute({ kind: 'area', slot, area: 'swarm' }); }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <Text testID="hostile-notice-name" numberOfLines={2} ellipsizeMode="tail" style={[theme.text, { flexShrink: 1 }]}>HOSTILE // {title}</Text>
      <Text style={[theme.text, { flexShrink: 0 }]}>[ ANSWER ]</Text>
    </View>
  </Pressable>;
}

/**
 * A raid under way (#517) shares the hostile slot, so it takes the hostile notice's place, with its rules: a route to
 * SWARM, not a live region, closing the phone's flow rather than pushing the first work card down. Battles fight
 * themselves, so the control says VIEW, not ANSWER.
 */
function RaidNotice({ slot }: { slot: string }) {
  const name = useGame((game) => raidView(game, CONTENT)?.name ?? null);
  if (name === null) return null;
  return <Pressable testID="raid-notice" accessibilityRole="button" accessibilityLabel={'RAID // ' + name + ' [ VIEW ] - follow this raid in SWARM'}
    style={theme.button} onPress={() => { requestRoute({ kind: 'area', slot, area: 'swarm' }); }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <Text testID="raid-notice-name" numberOfLines={2} ellipsizeMode="tail" style={[theme.text, { flexShrink: 1 }]}>RAID // {name}</Text>
      <Text style={[theme.text, { flexShrink: 0 }]}>[ VIEW ]</Text>
    </View>
  </Pressable>;
}

/** The notices a phone shows at the end of the pane's flow rather than under the area tabs. */
export function WorkspaceNotices({ workspace }: { workspace: ReturnType<typeof useWorkspace> }) {
  const { slot, areas, active, tools } = workspace;
  if (!slot || areas.length === 0 || !tools || active === 'swarm') return null;
  return <View style={{ paddingTop: 4 }}><HostileNotice slot={slot} /><RaidNotice slot={slot} /></View>;
}

/** `flow`: the phone's one scroll, where the hostile notice moves to WorkspaceNotices at the end of the pane. */
export function WorkspaceHeader({ workspace, flow = false }: { workspace: ReturnType<typeof useWorkspace>; flow?: boolean }) {
  const { slot, areas, active, select, tools, focusRoute, focused } = workspace;
  const tabs = useRef<Partial<Record<WorkspaceArea, ComponentRef<typeof Pressable> | null>>>({});
  useLayoutEffect(() => {
    if (focusRoute === null || focusRoute.nativeRemedy !== undefined) return;
    tabs.current[focusRoute.area]?.focus();
    focused();
  }, [focusRoute, focused]);
  const signal = useGame((game) => wildEncounterView(game, CONTENT)?.title ?? null);
  if (!slot || areas.length === 0) return null;
  return <View style={{ paddingHorizontal: 16, gap: 4 }}>
    <View testID={'workspace-' + slot} role="tablist" aria-label={slot.toLowerCase() + ' workspace areas'} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {areas.map((area) => <Pressable key={area} ref={(node) => { tabs.current[area] = node; }} collapsable={false} testID={'workspace-' + slot + '-' + area} accessibilityRole="tab"
        accessibilityLabel={areaTitles[area] + ' in ' + slot} aria-selected={area === active}
        accessibilityState={{ selected: area === active }} style={[theme.button, { paddingHorizontal: 8 }, area !== active && theme.disabled]}
        onPress={() => { select(area); }}><Text style={theme.muted}>{areaTitles[area]}</Text></Pressable>)}
    </View>
    {!flow && tools && active !== 'swarm' && <HostileNotice slot={slot} />}
    {!flow && tools && active !== 'swarm' && <RaidNotice slot={slot} />}
    {tools && signal !== null && active !== 'swarm' && <Pressable testID="wild-signal-notice" accessibilityRole="button"
      accessibilityLabel={'SIGNAL PENDING // ' + signal + ' [ REVIEW ] - review this wild signal'} style={theme.button} onPress={() => { requestRoute({ kind: 'area', slot, area: 'swarm' }); }}>
      {/* The name may take two lines (vote-1795208946788-lpjbyc5, #359): held to one, it lost about 91px at 390
          ("Lex Parse..."), so a sighted player could not read which signal waits. Two lines bound the cost to
          about 22px over the one-line notice; past two the name still ellipses. [ REVIEW ] is its own element so
          the affordance can never be ellipsed away, and the full label is still the visible text of the
          control, which axe's label-content-name-mismatch requires.
          [ REVIEW ] must not shrink (#162): react-native-web 0.21 let every Text give way, so the two shared the
          shortfall in proportion to their widths and the affordance broke onto three lines at 360. 0.22 defaults
          Text to flexShrink 0 (#809); both values stay explicit so the layout does not rest on that default. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <Text testID="wild-signal-name" numberOfLines={2} ellipsizeMode="tail" style={[theme.text, { flexShrink: 1 }]}>SIGNAL PENDING // {signal}</Text>
        <Text testID="wild-signal-review" style={[theme.text, { flexShrink: 0 }]}>[ REVIEW ]</Text>
      </View>
    </Pressable>}
  </View>;
}

/** Native content refs attach before this trailing sibling measures the admitted action. */
export function WorkspaceNativeReveal({ workspace }: { workspace: ReturnType<typeof useWorkspace> }) {
  const { active, focusRoute, focused, slot } = workspace;
  const reveal = useContext(NativeRemedyScroll)?.reveal;
  useLayoutEffect(() => {
    const control = focusRoute?.nativeRemedy?.control;
    if (focusRoute === null || control === undefined || !reveal || active !== focusRoute.area || slot !== focusRoute.slot) return;
    let mounted = true;
    let frame = 0;
    const current = () => mounted && nativeControlStillValid(focusRoute);
    const stop = (opened: boolean) => {
      const announce = opened && current();
      mounted = false;
      if (isCurrentNativeRemedy(focusRoute)) cancelNativeRemedy();
      if (announce) AccessibilityInfo.announceForAccessibility(areaTitles[focusRoute.area] + ' in ' + focusRoute.slot);
      focused();
    };
    const attempt = () => {
      if (!mounted) return;
      if (!current()) { stop(false); return; }
      reveal(control, current, (opened) => {
        if (!current()) return;
        if (opened) stop(true);
        else frame = requestAnimationFrame(attempt);
      });
    };
    // One bounded wait covers content commits, native measure callbacks and pinned chrome layout.
    const deadline = setTimeout(() => { if (mounted) stop(false); }, 900);
    frame = requestAnimationFrame(attempt);
    return () => {
      mounted = false;
      clearTimeout(deadline);
      cancelAnimationFrame(frame);
    };
  }, [active, focusRoute, focused, reveal, slot]);
  return null;
}
