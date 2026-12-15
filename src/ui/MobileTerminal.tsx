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
import { Children, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, ScrollView, useWindowDimensions } from 'react-native';
import { View } from './PhaseTheme';
import Pane from './TerminalPane';
import { forecastPinned as forecastJoins, hudPinned, type HudHeights } from './hudPin';
import { NativeControlRegistry, type NativeControlHost, type NativeRemedyControl } from './nativeRemedyControls';
import { NativeRemedyScroll } from './NativeRemedyActions';
import { setNoteRevealer } from './noteCue';
import { palette } from './theme';
import NativeWarningCue from './NativeWarningCue';
import { useNativeWarningPin } from './useNativeWarningPin';

interface ScrollNode { getScrollableNode?: () => { style?: { scrollPaddingTop: string } } | null }

export default function MobileTerminal({ active, activePane, navigation, header, band, hud, forecast, body }: {
  active: string; activePane: () => string; navigation: ReactNode; header: ReactNode; band: (region: Ref<ComponentRef<typeof View>>) => ReactNode; hud: ReactNode; forecast: ReactNode; body: ReactNode;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const warningRegion = useRef<ComponentRef<typeof View>>(null);
  const bandHost = useRef<ComponentRef<typeof View>>(null);
  const cueHost = useRef<ComponentRef<typeof View>>(null);
  const window = useWindowDimensions();
  const epoch = [window.width, window.height, window.fontScale].join('/');
  const pin = useNativeWarningPin(epoch, scroll, bandHost, cueHost);
  const native = Platform.OS !== 'web';
  const full = pin.mode === 'full';
  const chrome = useChromeHeights(window.height);
  const [controls] = useState(() => new Map<NativeRemedyControl, NativeControlHost>());
  const hudHeight = full ? chrome.pinnedHeight : 0;
  const pinnedHeight = pin.mode === 'cue' ? pin.cueHeight ?? 0 : full ? (pin.bandHeight ?? chrome.band) + hudHeight : 0;
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [active]);
  useScrollPadding(scroll, pinnedHeight);
  useNoteReveal(scroll, pinnedHeight, native);
  const resources = <View testID="hud-region" onLayout={chrome.measure('hud')}>{hud}</View>;
  const outlook = <View testID="forecast-region" onLayout={chrome.measure('forecast')}>{forecast}</View>;
  const chromeEpoch = epoch + '/' + pin.mode;
  const currentChrome = useRef(chromeEpoch);
  useLayoutEffect(() => { currentChrome.current = chromeEpoch; }, [chromeEpoch]);
  const reveal = useCallback<NonNullable<React.ContextType<typeof NativeRemedyScroll>>['reveal']>((target, current, end) => {
    const button = controls.get(target);
    revealControl(scroll.current, button, pinnedHeight, () => current() && currentChrome.current === chromeEpoch && controls.get(target) === button, end);
  }, [chromeEpoch, controls, pinnedHeight]);
  return <NativeRemedyScroll.Provider value={native ? { reveal, activePane } : null}><NativeControlRegistry.Provider value={native ? controls : null}><View testID="terminal-mobile" role="main" aria-label="Terminal panes" style={{ flex: 1, minHeight: 0 }}>
    <ScrollView ref={scroll} testID="terminal-primary-scroll" style={{ flex: 1, minHeight: 0 }}
      contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled"
      onLayout={native ? (event) => { pin.layout('viewport', event); } : undefined}
      stickyHeaderIndices={native ? pin.mode === 'cue' ? [1] : full ? [2] : [] : [1]}>
      {/* Web counts empty child slots when assigning sticky indices. */}
      {Children.toArray([header, native && <View key="warning-entry" style={{ backgroundColor: palette.background }}>
        <NativeWarningCue mode={pin.mode} cueHeight={pin.cueHeight} cue={cueHost} epoch={epoch} active={active} scroll={scroll}
          region={warningRegion} onLayout={(event) => { pin.layout('cue', event); }} />
      </View>])}
      <View key="full-warning-chrome" testID="sticky-chrome" {...({ dataSet: { hudPinned: full && chrome.hud ? 'yes' : 'no',
        forecastPinned: full && chrome.forecast ? 'yes' : 'no' } } as object)} style={{ backgroundColor: palette.background }}>
        <View testID={native ? 'warning-band-layout' : undefined} ref={bandHost} collapsable={!native} onLayout={(event) => {
          chrome.measure('band')(event);
          if (native) pin.layout('band', event);
        }}>{band(warningRegion)}</View>{full && chrome.hud && resources}{full && chrome.forecast && outlook}
      </View>
      {(!full || !chrome.hud) && resources}{(!full || !chrome.forecast) && outlook}{body}<Pane slots={[active]} flow />
    </ScrollView>
    {navigation}
  </View></NativeControlRegistry.Provider></NativeRemedyScroll.Provider>;
}

/**
 * Off the web, focus does not scroll, so the note's phone cue (#655 option B) asks this scroll to bring the note's row
 * just below the pinned chrome, without animation, as revealControl does for a remedy. On the web the row's own
 * focus() scrolls it under the scroll padding set above, so nothing is registered there.
 */
function useNoteReveal(scroll: { current: ComponentRef<typeof ScrollView> | null }, pinnedHeight: number, native: boolean) {
  useEffect(() => {
    if (!native) return undefined;
    setNoteRevealer((row) => {
      const host = scroll.current;
      const content = host?.getInnerViewRef();
      if (!host || !content) return;
      row.measureLayout(content, (_x, y) => {
        host.scrollTo({ y: Math.max(0, y - pinnedHeight - 4), animated: false });
      }, () => undefined);
    });
    return () => { setNoteRevealer(null); };
  }, [scroll, pinnedHeight, native]);
}

function useScrollPadding(scroll: { current: ComponentRef<typeof ScrollView> | null }, height: number) {
  useEffect(() => {
    const node = (scroll.current as unknown as ScrollNode | null)?.getScrollableNode?.();
    if (node?.style) node.style.scrollPaddingTop = String(Math.ceil(height)) + 'px';
  }, [height, scroll]);
}

/** The established combined HUD/forecast rule stays independent of the native full-band budget. */
function useChromeHeights(windowHeight: number) {
  const [heights, setHeights] = useState<HudHeights & { forecast: number }>({ band: 0, hud: 0, forecast: 0 });
  const [hud, setHud] = useState(true);
  const [forecast, setForecast] = useState(false);
  const nextHud = hudPinned(heights, windowHeight, hud);
  const nextForecast = forecastJoins(heights, heights.forecast, windowHeight, nextHud, forecast);
  if (nextHud !== hud) setHud(nextHud);
  if (nextForecast !== forecast) setForecast(nextForecast);
  const measure = (key: keyof typeof heights) => (event: { nativeEvent: { layout: { height: number } } }) => {
    const height = Math.round(event.nativeEvent.layout.height);
    setHeights((current) => current[key] === height ? current : { ...current, [key]: height });
  };
  return { measure, hud, forecast, band: heights.band, pinnedHeight: (hud ? heights.hud : 0) + (forecast ? heights.forecast : 0) };
}

function revealControl(host: ComponentRef<typeof ScrollView> | null, button: NativeControlHost | undefined, pinnedHeight: number,
  valid: () => boolean, end: (opened: boolean) => void) {
  const content = host?.getInnerViewRef();
  const viewport = host?.getNativeScrollRef();
  if (!host || !content || !viewport || !button) { end(false); return; }
  // The content-relative offset is independent of prior scroll position and of the sticky subtree.
  button.measureLayout(content, (_x, y) => {
    if (!valid()) return;
    host.scrollTo({ y: Math.max(0, y - pinnedHeight - 4), animated: false });
    requestAnimationFrame(() => {
      if (!valid()) return;
      viewport.measureInWindow((vx, vy, vw, vh) => {
        if (!valid()) return;
        button.measureInWindow((x, top, width, height) => {
          if (!valid()) return;
          const visible = width >= 44 && height >= 44 && x >= vx && x + width <= vx + vw &&
            top >= vy + pinnedHeight && top + height <= vy + vh;
          end(visible);
        });
      });
    });
  }, () => { if (valid()) end(false); });
}
