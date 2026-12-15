/**
 * Two test-only sim policies for slice 02 (#671), never in SIM_POLICIES: the careful bot (STEALTH, unchanged) with its
 * answers to finds replaced. OPPORTUNIST Inspects while it knows no tell for the card, takes when every known tell is
 * absent and leaves when one is present; REPORTER reports every find. Both wipe voluntarily once an iteration's finds
 * are answered, until `lastIteration`, then play that iteration to its end, so a run crosses several deals cheaply.
 */
import type { ContentRegistry } from '../src/content/registry';
import type { ChoiceRole } from '../src/content/schemaObservation';
import { findTells, presentationToken, resolveDilemma, voluntaryWipe, type GameState } from '../src/engine';
import { choiceCost } from '../src/engine/phasePrice';
import { canAfford } from '../src/engine/query';
import { botStep } from '../src/engine/sim/bot';
import type { SimPolicy } from '../src/engine/sim/policy';

type Chooser = (s: GameState, findId: string, reg: ContentRegistry) => ChoiceRole;

const opportunist: Chooser = (s, findId, reg) => {
  const lines = findTells(s, findId, reg);
  if (lines.length === 0) return 'inspect';
  return lines.some((line) => line.present) ? 'leave' : 'take';
};
const reporter: Chooser = () => 'report';

/** Answers the find on screen by role; an unaffordable answer falls back to the free Leave. */
function answerFind(s: GameState, reg: ContentRegistry, choose: Chooser): GameState | null {
  const find = reg.dilemmas.find((dilemma) => dilemma.id === s.activeDilemmaId && dilemma.observation !== undefined);
  const token = presentationToken(s);
  if (find === undefined || token === null) return null;
  const wanted = find.choices.find((choice) => choice.role === choose(s, find.id, reg));
  const affordable = wanted !== undefined && canAfford(s, choiceCost(s, find, wanted, reg), reg);
  const choice = affordable ? wanted : find.choices.find((entry) => entry.role === 'leave');
  if (choice === undefined) return null;
  const result = resolveDilemma(s, find.id, choice.id, reg, token);
  return result.ok ? result.state : null;
}

function policy(id: string, summary: string, choose: Chooser, lastIteration: number): SimPolicy {
  return {
    id, summary,
    step(s, reg) {
      const answered = answerFind(s, reg, choose);
      if (answered !== null) return answered;
      const finds = [...reg.observation.finds.keys()];
      const done = finds.length > 0 && finds.every((find) => s.resolvedDilemmas.includes(find));
      if (done && s.iteration < lastIteration && s.activeDilemmaId === null && s.storyNotices.outcome === null) {
        const wiped = voluntaryWipe(s, reg);
        if (wiped.ok) return wiped.state;
      }
      return botStep(s, reg, 'STEALTH');
    },
  };
}

export const opportunistPolicy = (lastIteration: number): SimPolicy =>
  policy('OPPORTUNIST', 'reads finds: Inspects with no tell known, takes when none is shown, leaves when one is', opportunist, lastIteration);
export const reporterPolicy = (lastIteration: number): SimPolicy =>
  policy('REPORTER', 'reports every find', reporter, lastIteration);
