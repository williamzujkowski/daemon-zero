/**
 * Outcome copy (#664). Since #653 the outcome notice shows a committed choice's log text and then names its trait, so the
 * log text is the notice's only account of what the choice did. Two choices of one dilemma must not share it.
 */
import type { ContentRegistry } from './registry';

/** A line with its own label prefix removed: "Leave it: X" and "Take it: X" say the same thing, X. */
function account(label: string, logText: string): string {
  const prefix = label + ':';
  return (logText.startsWith(prefix) ? logText.slice(prefix.length) : logText).trim();
}

export function checkOutcomeCopyIntegrity(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const dilemma of reg.dilemmas) {
    const seen = new Map<string, string>();
    for (const choice of dilemma.choices) {
      const said = account(choice.label, choice.effects.logText);
      const earlier = seen.get(said);
      if (earlier === undefined) seen.set(said, choice.id);
      else problems.push(`dilemma "${dilemma.id}": choices "${earlier}" and "${choice.id}" share outcome copy "${said}"; each must say what that choice did`);
    }
  }
  return problems;
}
