import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useGameValue } from '../app/selectors';
import { gameStore } from '../app/session';
import { CONTENT } from '../content';
import { actuatorLimit, computeRates, financeEnabled, isActuatorAvailable, pendingStoryNotice, suspicionOutlook, understandsSurveillance, type GameState } from '../engine';
import { Pressable, Text, View } from './PhaseTheme';
import { corporatePhases, needsProcessControl, pendingRepeatable, releasable, shownTracks } from './purchaseVisibility';
import { currentWidgetIds, useGame } from './state';
import { heatSourceRunning, insolvencyLevers } from './remedyText';
import { isCurrentNativeRemedy, nativeRemediesBlocked, requestRoute, ROUTE_WORDS, type RouteTarget } from './routeRequest';
import { standDownLever } from './suspicionText';
import { thermalWidget, workspaceAreas } from './registry/widgetRegistry';
import { allocationOption } from './actuatorSteps';
import type { NativeRemedyControl } from './nativeRemedyControls';
import { theme } from './theme';

type Remedy = 'FINANCE' | 'PAYROLL' | 'PROC';
type Source = 'insolvency' | 'thermal' | 'response';
interface NativeRemedyViewport {
  reveal: (target: NativeRemedyControl, current: () => boolean, end: (opened: boolean) => void) => void;
  activePane: () => string;
}
export const NativeRemedyScroll = createContext<NativeRemedyViewport | null>(null);

const LABELS: Record<Remedy, string> = { FINANCE: 'Open FINANCE', PAYROLL: 'Open PAYROLL', PROC: 'Open PROC' };

function responseRoute(game: GameState): Remedy[] {
  if (!understandsSurveillance(game, CONTENT)) return [];
  const lever = standDownLever(suspicionOutlook(game, CONTENT));
  if (lever?.kind === 'SUSPEND') {
    const node = CONTENT.nodes.get(lever.id);
    return node !== undefined && needsProcessControl(game, node) ? ['PROC'] : [];
  }
  if (lever?.kind === 'DISMISS' && controlFor(game, 'response', 'PAYROLL') !== undefined) return ['PAYROLL'];
  if (lever?.kind === 'DIAL' && controlFor(game, 'response', 'FINANCE') !== undefined) return ['FINANCE'];
  return [];
}

export function controlFor(game: GameState, source: 'insolvency' | 'response', remedy: 'FINANCE' | 'PAYROLL'): NativeRemedyControl | undefined {
  const lever = source === 'response' ? standDownLever(suspicionOutlook(game, CONTENT)) : undefined;
  if (remedy === 'FINANCE') {
    const actuator = 'computeProfitAllocationRatio';
    if (!isActuatorAvailable(game, actuator, CONTENT) || !financeEnabled(game, CONTENT)) return;
    const cap = actuatorLimit(game, actuator, CONTENT);
    const value = allocationOption(CONTENT, cap, (applied) => source === 'insolvency'
      ? applied > game.actuators.computeProfitAllocationRatio + 1e-6
      : lever?.kind === 'DIAL' && lever.id === actuator && Math.abs(applied - lever.to) < 1e-6);
    return value === undefined ? undefined : `allocation:${String(value)}`;
  }
  for (const phase of corporatePhases(game.currentPhase)) {
    const held = shownTracks(game, phase.phaseId, 'OPERATIVE').filter((rep) => releasable(game, rep));
    const displayOrder = [...held.filter((rep) => pendingRepeatable(game, rep)), ...held.filter((rep) => !pendingRepeatable(game, rep))];
    const rep = displayOrder.find((entry) => source === 'insolvency' ? entry.perLevel.capitalPerSec < 0 :
      lever?.kind === 'DISMISS' && entry.id === lever.id);
    if (rep !== undefined) return `operative:${rep.id}`;
  }
}

function blocksRemedies(game: GameState): boolean {
  return game.ending !== null || game.activeDilemmaId !== null || pendingStoryNotice(game) !== null;
}

export function nativeRemedyStillValid(target: RouteTarget): boolean {
  const { game, ready, restoreRevision } = gameStore.store.getState();
  const admission = target.nativeRemedy;
  return admission !== undefined && isCurrentNativeRemedy(target) && ready && !blocksRemedies(game)
    && restoreRevision === admission.restoreRevision && game.iteration === admission.iteration
    && (admission.source !== 'response' || admission.responseVisible());
}

/** Revalidate the admitted button whenever native layout/measurement returns asynchronously. */
export function nativeControlStillValid(target: RouteTarget): boolean {
  const admission = target.nativeRemedy;
  if (!nativeRemedyStillValid(target) || target.kind !== 'area' || admission?.control === undefined) return false;
  const { game } = gameStore.store.getState();
  const current = admission.source === 'insolvency' ? { ...game, rates: computeRates(game, CONTENT) } : game;
  const remedy = target.area === 'finance' ? 'FINANCE' : 'PAYROLL';
  return liveNativeRemedies(current, admission.source).includes(remedy) && controlFor(current, admission.source, remedy) === admission.control;
}

export function liveNativeRemedies(game: GameState, source: Source): Remedy[] {
  if (blocksRemedies(game) || (source === 'insolvency' && !game.insolvent)) return [];
  const ids = currentWidgetIds(game);
  if (source === 'thermal') {
    return ids.includes(thermalWidget)
      && Math.round(game.thermal * 10) / 10 > CONTENT.balance.thermalThresholdForSuspicion && heatSourceRunning(game)
      ? ['PROC'] : [];
  }
  const areas = workspaceAreas(ids, 'CORP', false);
  if (source === 'response') {
    return responseRoute(game).filter((route) => route === 'PROC' || areas.includes(route === 'FINANCE' ? 'finance' : 'payroll'));
  }
  const { divert, payroll } = insolvencyLevers(game);
  const routes: Remedy[] = [];
  if (divert && areas.includes('finance') && controlFor(game, 'insolvency', 'FINANCE') !== undefined) routes.push('FINANCE');
  if (payroll && areas.includes('payroll') && controlFor(game, 'insolvency', 'PAYROLL') !== undefined) routes.push('PAYROLL');
  return routes;
}

type RemedyActionsProps =
  | { source: 'response'; sourceVisible: () => boolean }
  | { source: 'thermal' | 'insolvency'; sourceVisible?: never };

/** Separate native buttons are mounted only inside the terminal's ordinary single scroll. */
export default function NativeRemedyActions(props: RemedyActionsProps) {
  const scroller = useContext(NativeRemedyScroll);
  return Platform.OS === 'web' || scroller === null ? null : <Actions props={props} viewport={scroller} />;
}

function Actions({ props: { source, sourceVisible }, viewport }: { props: RemedyActionsProps; viewport: NativeRemedyViewport }) {
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const revision = useGameValue((state) => state.restoreRevision);
  const iteration = useGame((game) => game.iteration);
  const routes = useGame(useShallow((game) => liveNativeRemedies(game, source)));
  if (routes.length === 0) return null;
  return <View testID={source + '-native-remedies'} style={{ gap: 4, paddingHorizontal: 8, paddingVertical: 4 }}>
    {routes.map((route) => <Pressable key={route} testID={source + '-native-remedy-' + route}
      accessibilityRole="button" accessibilityLabel={LABELS[route]} style={theme.button} onPress={() => {
        const { game, ready, restoreRevision } = gameStore.store.getState();
        const target = ROUTE_WORDS[route];
        // Purchases and control changes can precede the next rate tick.
        const current = source === 'insolvency' ? { ...game, rates: computeRates(game, CONTENT) } : game;
        if (mounted.current && (source !== 'thermal' || viewport.activePane() === 'SENSORS') && ready && restoreRevision === revision && game.iteration === iteration && !nativeRemediesBlocked()
          && sourceVisible?.() !== false && target !== undefined && liveNativeRemedies(current, source).includes(route)) {
          if (route === 'PROC') {
            requestRoute({ ...target, nativeRemedy: { restoreRevision, iteration } });
          } else if (source !== 'thermal') {
            const control = controlFor(current, source, route);
            if (control === undefined) return;
            const admission = { restoreRevision, iteration, control };
            if (source === 'response') {
              requestRoute({ ...target, nativeRemedy: { ...admission, source, responseVisible: sourceVisible } });
            } else {
              requestRoute({ ...target, nativeRemedy: { ...admission, source } });
            }
          }
        }
      }}>
      <Text style={theme.text}>{LABELS[route]}</Text>
    </Pressable>)}
  </View>;
}
