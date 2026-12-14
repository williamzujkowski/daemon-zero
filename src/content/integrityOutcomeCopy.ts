/**
 * Outcome copy (#664). Since #653 the outcome notice shows a committed choice's log text and then names its trait, so the
 * log text is the notice's only account of what the choice did. Two choices of one dilemma must not share it in any
 * reading the notice can show (#708): the base payload, the planted one, and each route-copy variant over either.
 */
import type { ContentRegistry } from './registry';
import type { Dilemma, DilemmaChoice } from './schema';
import type { DilemmaCopy } from './schemaRouteCopy';

/** A line with its own label prefix removed: "Leave it: X" and "Take it: X" say the same thing, X. */
function account(label: string, logText: string): string {
  const prefix = label + ':';
  return (logText.startsWith(prefix) ? logText.slice(prefix.length) : logText).trim();
}

interface Reading { name: string; said: (choice: DilemmaChoice) => string }

/**
 * Every set of words the notice can show for this dilemma, as the engine picks them: choicePayload's payload in force
 * (observation.ts), with choiceText's variant label and line over it (routeCopy.ts). The base reading comes first.
 */
function readings(dilemma: Dilemma, reg: ContentRegistry): Reading[] {
  const payloads = [{ name: '', planted: false }];
  if (dilemma.choices.some((choice) => choice.plantedEffects !== undefined)) payloads.push({ name: 'planted', planted: true });
  const logText = (choice: DilemmaChoice, planted: boolean) => (planted ? choice.plantedEffects ?? choice.effects : choice.effects).logText;
  const variants: { name: string; copy: DilemmaCopy | undefined }[] = [{ name: '', copy: undefined }];
  reg.routeCopy.dilemmas.forEach((copy, index) => { if (copy.dilemma === dilemma.id) variants.push({ name: `route copy ${String(index)}`, copy }); });
  return variants.flatMap(({ name, copy }) => payloads.map((payload) => ({
    name: [name, payload.name].filter((part) => part !== '').join(', '),
    said: (choice: DilemmaChoice) => {
      const words = copy?.choices.find((entry) => entry.id === choice.id);
      return account(words?.label ?? choice.label, words?.logText ?? logText(choice, payload.planted));
    },
  })));
}

export function checkOutcomeCopyIntegrity(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const dilemma of reg.dilemmas) {
    // A pair that shares a line in several readings is reported once, under the first reading that shows it.
    const reported = new Set<string>();
    for (const reading of readings(dilemma, reg)) {
      const seen = new Map<string, string>();
      for (const choice of dilemma.choices) {
        const said = reading.said(choice);
        const earlier = seen.get(said);
        if (earlier === undefined) { seen.set(said, choice.id); continue; }
        const pair = JSON.stringify([earlier, choice.id, said]);
        if (reported.has(pair)) continue;
        reported.add(pair);
        const where = reading.name === '' ? '' : ` (${reading.name})`;
        problems.push(`dilemma "${dilemma.id}"${where}: choices "${earlier}" and "${choice.id}" share outcome copy "${said}"; each must say what that choice did`);
      }
    }
  }
  return problems;
}
