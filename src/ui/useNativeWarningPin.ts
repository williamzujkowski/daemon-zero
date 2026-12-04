import { useCallback, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, type ScrollView, type View } from 'react-native';
import { measuredAtWidth, recordWarningLayout, warningMeasurements, warningPinMode,
  type NativeLayoutSize, type PinArea, type WarningMeasurements } from './nativeWarningPin';

type LayoutEvent = { nativeEvent: { layout: NativeLayoutSize } };

type Host<T> = { current: T | null };

export function useNativeWarningPin(epoch: string, scroll: Host<ComponentRef<typeof ScrollView>>,
  band: Host<ComponentRef<typeof View>>, cue: Host<ComponentRef<typeof View>>) {
  const [measurement, setMeasurement] = useState<WarningMeasurements>({ epoch, layouts: {} });
  const [overflow, setOverflow] = useState(false);
  const current = useRef(epoch);
  const update = useCallback((area: PinArea, layout: NativeLayoutSize) => {
    if (current.current === epoch) setMeasurement((old) => recordWarningLayout(old, epoch, area, layout));
  }, [epoch]);
  const { viewport, band: fullBand, cue: button } = warningMeasurements(measurement, epoch);
  const bandHeight = measuredAtWidth(viewport, fullBand);
  const cueHeight = measuredAtWidth(viewport, button);
  const native = Platform.OS !== 'web';
  const mode = native ? warningPinMode(viewport?.height, bandHeight, cueHeight, overflow) : 'full';
  // Keep prior hysteresis while the new layout is awaiting evidence.
  if (native && viewport !== undefined && bandHeight !== undefined && (mode !== 'full') !== overflow) {
    setOverflow(mode !== 'full');
  }
  useLayoutEffect(() => {
    current.current = epoch;
    if (!native) return;
    // A new font/display epoch can have identical layout values and produce no onLayout event.
    const frame = requestAnimationFrame(() => {
      scroll.current?.getNativeScrollRef()?.measure((_x, _y, width, height) => { update('viewport', { width, height }); });
      band.current?.measure((_x, _y, width, height) => { update('band', { width, height }); });
      cue.current?.measure((_x, _y, width, height) => { update('cue', { width, height }); });
    });
    return () => { cancelAnimationFrame(frame); };
  }, [band, cue, epoch, native, scroll, update]);

  return { mode, bandHeight, cueHeight, layout: (area: PinArea, event: LayoutEvent) => { update(area, event.nativeEvent.layout); } };
}
