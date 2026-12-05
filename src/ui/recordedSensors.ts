/** The Sensors fold and its tab cue use the same live listening-post and decoder gates. */
import { CONTENT } from '../content';
import { recordedTransmissions, retiredWidgets, type GameState } from '../engine';

import { forecastWidget, listeningPostWidget } from './registry/widgetRegistry';

export function sensorRecords(game: GameState) {
  if (!game.unlockedWidgets.includes(listeningPostWidget)) return [];
  const retired = retiredWidgets(game, CONTENT);
  if (retired.includes(listeningPostWidget) || retired.includes(forecastWidget)) return [];
  return recordedTransmissions(game, CONTENT, forecastWidget);
}

export function earlierRunRecords(records: ReturnType<typeof sensorRecords>): boolean {
  return records.every((record) => (record.requirements.minIteration ?? 1) > 1
    && record.requirements.forbidsResolvedDilemmas?.includes(record.sourceDilemmaId));
}

export function sensorRecordCue(game: GameState): string | null {
  const records = sensorRecords(game);
  return records.length === 0 ? null
    : earlierRunRecords(records) ? 'earlier-run records available' : 'recorded transmissions available';
}
