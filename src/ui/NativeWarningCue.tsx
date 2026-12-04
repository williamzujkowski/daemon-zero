import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { gameStore } from '../app/session';
import { pendingStoryNotice } from '../engine';
import { AccessibilityInfo, type LayoutChangeEvent, type ScrollView } from 'react-native';
import { Pressable, Text, View } from './PhaseTheme';
import { focusHeading } from './focusHeading';
import { cancelNativeRemedy, nativeNavigationRevision, nativeRemediesBlocked } from './routeRequest';
import { theme } from './theme';
import type { WarningPinMode } from './nativeWarningPin';

type Host<T> = { current: T | null };

function warningSession(): string | null {
  const { ready, restoreRevision, game } = gameStore.store.getState();
  if (!ready || nativeRemediesBlocked() || game.activeDilemmaId !== null || game.ending !== null || pendingStoryNotice(game) !== null) return null;
  return [restoreRevision, game.iteration, game.currentPhase].join('/');
}

export default function NativeWarningCue({ mode, cueHeight, cue, epoch, active, scroll, region, onLayout }: {
  mode: WarningPinMode; cueHeight: number | undefined; epoch: string; active: string;
  scroll: Host<ComponentRef<typeof ScrollView>>; region: Host<ComponentRef<typeof View>>;
  cue: Host<ComponentRef<typeof View>>; onLayout: (event: LayoutChangeEvent) => void;
}) {
  const generation = useRef(0);
  useLayoutEffect(() => () => { generation.current++; }, [active, cueHeight, epoch, mode]);
  const available = mode === 'cue';
  const open = () => {
    const host = scroll.current;
    const destination = region.current;
    const content = host?.getInnerViewRef();
    const session = warningSession();
    if (!available || cueHeight === undefined || !host || !content || !destination || session === null) return;
    cancelNativeRemedy();
    const request = ++generation.current;
    const navigation = nativeNavigationRevision();
    const current = () => request === generation.current && navigation === nativeNavigationRevision() &&
      destination === region.current && session === warningSession();
    destination.measureLayout(content, (_x, y) => {
      if (!current()) return;
      host.scrollTo({ y: Math.max(0, y - cueHeight - 4), animated: false });
      requestAnimationFrame(() => {
        const viewport = host.getNativeScrollRef();
        if (!viewport || !current()) return;
        viewport.measureInWindow((_x, top, _width, height) => {
          if (!current()) return;
          destination.measureInWindow((_left, y, _w, h) => {
            if (!current() || h <= 0 || y < top + cueHeight || y >= top + height) return;
            void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
              if (enabled && current()) focusHeading(destination);
            });
          });
        });
      });
    }, () => {});
  };
  if (!available && mode !== 'measure-cue') return null;
  return <View testID="warning-cue-layout" ref={cue} collapsable={false} onLayout={onLayout}
    importantForAccessibility={available ? 'auto' : 'no-hide-descendants'}
    pointerEvents={available ? 'auto' : 'none'} style={available ? undefined : { opacity: 0 }}>
    <Pressable testID="warning-compact-cue" accessibilityRole="button" accessibilityLabel="Show run-ending warnings"
      disabled={!available} onPress={available ? open : undefined} style={theme.button}>
      <Text style={theme.text}>WARNINGS</Text>
    </Pressable>
  </View>;
}
