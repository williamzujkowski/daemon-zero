import { describe, expect, it } from 'vitest';
import { recordWarningMeasurement, warningMeasurements, warningPinMode } from '../src/ui/nativeWarningPin';

describe('native warning prototype measured budget', () => {
  it.each([154, 176])('retains the ordinary full pin at %.0fdp', (band) => {
    expect(warningPinMode(534.5, band, null, 'full')).toBe('full');
  });

  it.each([[534.5, 385], [534.5, 420], [467, 467]])('requires measured summary at viewport %s and band %s', (viewport, band) => {
    expect(warningPinMode(viewport, band, null, 'full')).toBe('measure-cue');
    expect(warningPinMode(viewport, band, 57, 'measure-cue')).toBe('cue');
    expect(warningPinMode(viewport, band, 500, 'measure-cue')).toBe('flow');
  });

  it('explicitly handles missing, zero and tiny layout', () => {
    expect(warningPinMode(null, 100, 57, 'cue')).toBe('flow');
    expect(warningPinMode(534, null, 57, 'cue')).toBe('flow');
    expect(warningPinMode(0, 100, null, 'full')).toBe('flow');
    expect(warningPinMode(88, 80, null, 'full')).toBe('flow');
    expect(warningPinMode(500, 0, null, 'full')).toBe('full');
  });

  it('enters immediately and leaves only with the 8dp margin', () => {
    expect(warningPinMode(500, 175, 57, 'full')).toBe('full');
    expect(warningPinMode(500, 176, 57, 'full')).toBe('cue');
    expect(warningPinMode(500, 168, 57, 'cue')).toBe('cue');
    expect(warningPinMode(500, 167, 57, 'cue')).toBe('full');
  });
});

it('requires measurements from a new epoch even if every reported value stays the same', () => {
  const before = { epoch: '320/568/2', heights: { viewport: 467, band: 467, cue: 57 } };
  expect(warningMeasurements(before, '321/568/2')).toEqual({});
  const viewport = recordWarningMeasurement(before, '321/568/2', 'viewport', 467);
  expect(viewport).toEqual({ epoch: '321/568/2', heights: { viewport: 467 } });
  const band = recordWarningMeasurement(viewport, '321/568/2', 'band', 467);
  expect(warningPinMode(band.heights.viewport ?? null, band.heights.band ?? null, null, 'cue')).toBe('measure-cue');
  const cue = recordWarningMeasurement(band, '321/568/2', 'cue', 57);
  expect(warningMeasurements(cue, '321/568/2')).toEqual(before.heights);
});
