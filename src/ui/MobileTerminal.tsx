/** One primary mobile scroll keeps growing chrome from squeezing purchases away.
 * History opens separately so its virtualized list never nests in this scroll.
 *
 * The chrome arrives in pieces rather than one block so the run-ending alert band
 * can be a DIRECT child of this scroll, which is what makes it stick: position:sticky is
 * bounded by its containing block, so a band nested inside the chrome left the viewport
 * as soon as that ~300px block scrolled past (measured at 360x640). stickyHeaderIndices
 * is also the portable mechanism - bare React Native has no sticky styling.
 *
 * The resource HUD sticks with the band while both fit (hudPin.ts, vote-1795328874247-003j4kk), so scrolling to a
 * purchase keeps cycles, understanding, memory, thermal and suspicion in view (#365). It starts in the sticky block and
 * leaves it only when measured over the cap (large text, a stack of alerts), when it scrolls in place right under the
 * band; at the top of the scroll the two look the same. The interrupt forecast joins the pinned block only while the band,
 * the HUD and the forecast all fit the same cap (vote-1795335412078-ubcj3e7), else it scrolls in place under the HUD. While it sticks, the scroll's padding keeps a scrolled-to or focused control below it (WCAG 2.2 SC 2.4.11).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Pressable, Text, View } from './PhaseTheme';
import Pane from './TerminalPane';
import { forecastPinned as forecastJoins, hudPinned, type HudHeights } from './hudPin';
import { palette, theme } from './theme';
import { useNativeWarningPin } from './useNativeWarningPin';
import { focusHeading } from './focusHeading';

interface ScrollNode { getScrollableNode?: () => { style?: { scrollPaddingTop: string } } | null }

export default function MobileTerminal({ active, navigation, header, band, hud, forecast, body }: {
  active: string; navigation: ReactNode; header: ReactNode; band: (region: Ref<ComponentRef<typeof View>>) => ReactNode; hud: ReactNode; forecast: ReactNode; body: ReactNode;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const warningRegion = useRef<ComponentRef<typeof View>>(null);
  const window = useWindowDimensions();
  const epoch = [window.width, window.height, window.fontScale].join('/');
  const overflow = useNativeWarningPin(epoch, scroll);
  const { mode, live } = overflow;
  const native = Platform.OS !== 'web';
  const full = !native || mode === 'full';
  const showCue = mode === 'cue' || mode === 'measure-cue';
  const cueGeneration = useRef(0);
  useLayoutEffect(() => {
    cueGeneration.current++;
    return () => { cueGeneration.current++; };
  }, [active, epoch, live.cue, mode]);
  const [heights, setHeights] = useState<HudHeights & { forecast: number }>({ band: 0, hud: 0, forecast: 0 });
  // Starts pinned and keeps that until measured (hudPin.ts): moving the HUD remounts it and re-announces its alerts.
  const [pinned, setPinned] = useState(true);
  const next = hudPinned(heights, window.height, pinned);
  if (next !== pinned) setPinned(next);
  // The forecast joins the pinned HUD only while all three still fit the same cap (hudPin.ts), so it never costs the HUD its pin.
  const [forecastPinned, setForecastPinned] = useState(false);
  const nextForecast = forecastJoins(heights, heights.forecast, window.height, next, forecastPinned);
  if (nextForecast !== forecastPinned) setForecastPinned(nextForecast);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [active]);
  useEffect(() => {
    const node = (scroll.current as unknown as ScrollNode | null)?.getScrollableNode?.();
    if (node?.style) node.style.scrollPaddingTop = String(Math.ceil(heights.band + (pinned ? heights.hud : 0) + (forecastPinned ? heights.forecast : 0))) + 'px';
  }, [heights, pinned, forecastPinned]);
  const measured = (key: 'band' | 'hud' | 'forecast') => (event: { nativeEvent: { layout: { height: number } } }) => {
    const height = Math.round(event.nativeEvent.layout.height);
    setHeights((current) => current[key] === height ? current : { ...current, [key]: height });
  };
  const resources = <View testID="hud-region" onLayout={measured('hud')}>{hud}</View>;
  const openWarnings = () => {
    const host = scroll.current;
    const content = host?.getInnerViewRef();
    if (!host || !content || live.cue === undefined) return;
    const inset = mode === 'cue' ? live.cue : 0;
    const generation = ++cueGeneration.current;
    const destination = warningRegion.current;
    const current = () => cueGeneration.current === generation && warningRegion.current === destination;
    destination?.measureLayout(content, (_x, y) => {
      if (!current()) return;
      host.scrollTo({ y: Math.max(0, y - inset - 4), animated: false });
      requestAnimationFrame(() => {
        void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
          if (enabled && current()) focusHeading(destination);
        });
      });
    }, () => {});
  };
  useEffect(() => {
    if (native && live.viewport !== undefined && live.band !== undefined) {
      console.info('DAEMON_WARNING_PIN_PROTOTYPE ' + JSON.stringify({ epoch, mode, ...live }));
    }
  }, [epoch, live, mode, native]);
  const outlook = <View testID="forecast-region" onLayout={measured('forecast')}>{forecast}</View>;
  return <View testID="terminal-mobile" role="main" aria-label="Terminal panes" style={{ flex: 1, minHeight: 0 }}>
    <ScrollView ref={scroll} testID="terminal-primary-scroll" style={{ flex: 1, minHeight: 0 }}
      contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled"
      onLayout={native ? overflow.layout('viewport') : undefined}
      stickyHeaderIndices={native ? mode === 'cue' ? [1] : full ? [2] : [] : [1]}>
      {header}
      {native && <View key="native-warning-cue-slot" style={{ backgroundColor: palette.background }}>
        {showCue && <View testID="warning-cue-layout" ref={overflow.cue} collapsable={false} onLayout={overflow.layout('cue')}
          importantForAccessibility={mode === 'cue' ? 'auto' : 'no-hide-descendants'}
          pointerEvents={mode === 'cue' ? 'auto' : 'none'} style={mode === 'cue' ? undefined : { opacity: 0 }}>
          <Pressable testID="warning-compact-cue" accessibilityRole="button" accessibilityLabel="Show run-ending warnings"
            disabled={mode !== 'cue'} onPress={mode === 'cue' ? openWarnings : undefined} style={theme.button}><Text style={theme.text}>WARNINGS</Text></Pressable>
        </View>}
      </View>}
      <View key="full-warning-chrome" testID="sticky-chrome" {...({ dataSet: { hudPinned: pinned ? 'yes' : 'no', forecastPinned: forecastPinned ? 'yes' : 'no' } } as object)} style={{ backgroundColor: palette.background }}>
        <View testID="warning-band-layout" ref={overflow.band} collapsable={false} onLayout={(event) => {
          measured('band')(event);
          if (native) overflow.layout('band')(event);
        }}>{band(warningRegion)}</View>{full && pinned && resources}{full && forecastPinned && outlook}
      </View>
      {(!full || !pinned) && resources}{(!full || !forecastPinned) && outlook}{body}<Pane slots={[active]} flow />
    </ScrollView>
    {navigation}
  </View>;
}
