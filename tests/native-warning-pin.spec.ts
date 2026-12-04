import { expect, it } from 'vitest';
import { measuredAtWidth, recordWarningLayout, warningMeasurements, warningPinMode } from '../src/ui/nativeWarningPin';

it.each([154, 176])('keeps the ordinary full warning pin at %sdp', (band) => {
  expect(warningPinMode(534.5, band, undefined, false)).toBe('full');
});

it.each([[534.5, 385], [534.5, 420], [467, 467]])('measures an overflow cue for viewport %s and band %s', (viewport, band) => {
  expect(warningPinMode(viewport, band, undefined, false)).toBe('measure-cue');
  expect(warningPinMode(viewport, band, 57, true)).toBe('cue');
  expect(warningPinMode(viewport, band, 500, true)).toBe('flow');
});

it('handles missing, zero and tiny layout', () => {
  expect(warningPinMode(undefined, 100, 57, true)).toBe('flow');
  expect(warningPinMode(534, undefined, 57, true)).toBe('flow');
  expect(warningPinMode(0, 100, undefined, false)).toBe('flow');
  expect(warningPinMode(88, 80, undefined, false)).toBe('flow');
  expect(warningPinMode(500, 0, undefined, false)).toBe('full');
});

it('enters overflow immediately and leaves only with the 8dp margin', () => {
  expect(warningPinMode(500, 175, 57, false)).toBe('full');
  expect(warningPinMode(500, 176, 57, false)).toBe('cue');
  expect(warningPinMode(500, 168, 57, true)).toBe('cue');
  expect(warningPinMode(500, 167, 57, true)).toBe('full');
});

it('requires current width and epoch even when the numeric heights stay the same', () => {
  const size = { width: 320, height: 467 };
  const before = { epoch: '320/568/2', layouts: { viewport: size, band: size, cue: { width: 320, height: 57 } } };
  expect(warningMeasurements(before, '322/568/2')).toEqual({});
  const viewport = recordWarningLayout(before, '322/568/2', 'viewport', { ...size, width: 322 });
  expect(viewport).toEqual({ epoch: '322/568/2', layouts: { viewport: { ...size, width: 322 } } });
  expect(measuredAtWidth(viewport.layouts.viewport, size)).toBeUndefined();
  const band = recordWarningLayout(viewport, '322/568/2', 'band', { ...size, width: 322 });
  expect(measuredAtWidth(band.layouts.viewport, band.layouts.band)).toBe(467);
});
