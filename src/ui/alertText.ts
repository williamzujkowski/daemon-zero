/** The response rung in words, as MENU's status line and the model card's Limitations both say it (revision 5 B1, M4 I3). */
import { CONTENT } from '../content';

export const responseText = (level: number): string => 'Response: ' + (CONTENT.narrative.alertLevels[level]?.label ?? 'Elevated');
