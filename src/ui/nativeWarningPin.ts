import { HUD_PIN_HYSTERESIS_PX, HUD_PIN_SHARE } from './hudPin';

export type WarningPinMode = 'full' | 'measure-cue' | 'cue' | 'flow';

export function warningPinMode(viewport: number | undefined, band: number | undefined, cue: number | undefined, overflow: boolean): WarningPinMode {
  if (viewport === undefined || band === undefined) return 'flow';
  const budget = Math.min(viewport * HUD_PIN_SHARE, viewport - 44);
  if (band === 0 || band <= budget - (overflow ? HUD_PIN_HYSTERESIS_PX : 0)) return 'full';
  if (budget < 44) return 'flow';
  if (cue === undefined) return 'measure-cue';
  return cue >= 44 && cue <= budget ? 'cue' : 'flow';
}

export type PinArea = 'viewport' | 'band' | 'cue';
export interface NativeLayoutSize { width: number; height: number }
type NativeLayouts = Partial<Record<PinArea, NativeLayoutSize>>;
export interface WarningMeasurements { epoch: string; layouts: NativeLayouts }

export function warningMeasurements(measurement: WarningMeasurements, epoch: string): NativeLayouts {
  return measurement.epoch === epoch ? measurement.layouts : {};
}

export function recordWarningLayout(measurement: WarningMeasurements, epoch: string, area: PinArea, layout: NativeLayoutSize): WarningMeasurements {
  const layouts = warningMeasurements(measurement, epoch);
  const before = layouts[area];
  return before?.width === layout.width && before.height === layout.height ? measurement : { epoch, layouts: { ...layouts, [area]: layout } };
}

/** The band and cue have the full inner viewport width, allowing only native pixel rounding. */
export function measuredAtWidth(viewport: NativeLayoutSize | undefined, layout: NativeLayoutSize | undefined): number | undefined {
  return viewport && layout && viewport.width > 0 && Math.abs(viewport.width - layout.width) <= 1 ? layout.height : undefined;
}
