import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, type ScrollView, type View } from 'react-native';
import { recordWarningMeasurement, warningMeasurements, warningPinMode, type PinArea, type PinMeasurements, type PinMode } from './nativeWarningPin';

type Layout = { nativeEvent: { layout: { height: number } } };

/** Reset evidence for the full width/height/font tuple even when the next raw height equals the last. */
export function useNativeWarningPin(epoch: string, scroll: { current: ComponentRef<typeof ScrollView> | null }) {
  const band = useRef<ComponentRef<typeof View>>(null);
  const cue = useRef<ComponentRef<typeof View>>(null);
  const [measurement, setMeasurement] = useState<PinMeasurements>({ epoch, heights: {} });
  const [prior, setPrior] = useState<PinMode>('full');
  const current = useRef(epoch);
  const update = (area: PinArea, height: number) => {
    if (current.current !== epoch) return;
    setMeasurement((old) => recordWarningMeasurement(old, epoch, area, height));
  };
  const live = warningMeasurements(measurement, epoch);
  const native = Platform.OS !== 'web';
  const mode = native ? warningPinMode(live.viewport ?? null, live.band ?? null, live.cue ?? null, prior) : 'full';
  if (mode !== prior && mode !== 'flow') setPrior(mode);
  useLayoutEffect(() => {
    current.current = epoch;
    if (!native) return;
    // Layout may have the same value in a new font/display epoch and emit no onLayout event.
    const frame = requestAnimationFrame(() => {
      scroll.current?.getNativeScrollRef()?.measure((_x, _y, _w, h) => { update('viewport', h); });
      band.current?.measure((_x, _y, _w, h) => { update('band', h); });
      cue.current?.measure((_x, _y, _w, h) => { update('cue', h); });
    });
    return () => { cancelAnimationFrame(frame); };
    // The epoch controls layout reads. Measurements recorded within it do not start another read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch, native, scroll]);

  return { mode, live, band, cue, layout: (area: PinArea) => (event: Layout) => { update(area, event.nativeEvent.layout.height); } };
}
