import { createContext, useContext, useLayoutEffect, useRef, type ComponentRef } from 'react';
import { Platform, type View as NativeView } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useGameValue } from '../app/selectors';
import { gameStore } from '../app/session';
import { CONTENT } from '../content';
import { computeRates, financeEnabled, pendingStoryNotice, suspicionOutlook, understandsSurveillance, type GameState } from '../engine';
import { Pressable, Text, View } from './PhaseTheme';
import { needsProcessControl } from './purchaseVisibility';
import { currentWidgetIds, useGame } from './state';
import { heatSourceRunning, insolvencyLevers } from './remedyText';
import { isCurrentNativeRemedy, nativeRemediesBlocked, requestRoute, ROUTE_WORDS, type RouteTarget } from './routeRequest';
import { standDownLever } from './suspicionText';
import { thermalWidget, workspaceAreas } from './registry/widgetRegistry';
import { theme } from './theme';

type Remedy = 'FINANCE' | 'PAYROLL' | 'PROC';
type Source = 'insolvency' | 'thermal' | 'response';
interface NativeRemedyViewport {
  reveal: (target: ComponentRef<typeof NativeView>, current: () => boolean, end: (opened: boolean) => void) => void;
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
  if (lever?.kind === 'DISMISS' && CONTENT.repeatables.get(lever.id)?.kind === 'OPERATIVE') return ['PAYROLL'];
  if (lever?.kind === 'DIAL' && lever.id === 'computeProfitAllocationRatio' && financeEnabled(game, CONTENT)) return ['FINANCE'];
  return [];
}

function blocksRemedies(game: GameState): boolean {
  return game.ending !== null || game.activeDilemmaId !== null || pendingStoryNotice(game) !== null;
}

export function nativeRemedyStillValid(target: RouteTarget): boolean {
  const { game, ready, restoreRevision } = gameStore.store.getState();
  return target.nativeRemedy !== undefined && isCurrentNativeRemedy(target) && ready && !blocksRemedies(game)
    && restoreRevision === target.nativeRemedy.restoreRevision && game.iteration === target.nativeRemedy.iteration;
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
  if (divert && areas.includes('finance')) routes.push('FINANCE');
  if (payroll && areas.includes('payroll')) routes.push('PAYROLL');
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
          requestRoute({ ...target, nativeRemedy: { restoreRevision, iteration } });
        }
      }}>
      <Text style={theme.text}>{LABELS[route]}</Text>
    </Pressable>)}
  </View>;
}
