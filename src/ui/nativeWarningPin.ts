/** Disposable native overflow prototype. Heights are native dp, not clipped screen rectangles. */
export type PinMode = 'full' | 'measure-cue' | 'cue' | 'flow';

export function warningPinMode(viewport: number | null, band: number | null, cue: number | null, before: PinMode): PinMode {
  if (viewport === null || band === null) return 'flow';
  const budget = Math.min(viewport * 0.35, viewport - 44);
  const returnMargin = before === 'cue' || before === 'measure-cue' ? 8 : 0;
  if (band === 0 || band <= budget - returnMargin) return 'full';
  if (budget < 44) return 'flow';
  if (cue === null) return 'measure-cue';
  return cue >= 44 && cue <= budget ? 'cue' : 'flow';
}

export type PinArea = 'viewport' | 'band' | 'cue';
export interface PinMeasurements {
  epoch: string;
  heights: Partial<Record<PinArea, number>>;
}

export function warningMeasurements(measurement: PinMeasurements, epoch: string): PinMeasurements['heights'] {
  return measurement.epoch === epoch ? measurement.heights : {};
}

export function recordWarningMeasurement(measurement: PinMeasurements, epoch: string, area: PinArea, height: number): PinMeasurements {
  const heights = warningMeasurements(measurement, epoch);
  return heights[area] === height ? measurement : { epoch, heights: { ...heights, [area]: height } };
}
