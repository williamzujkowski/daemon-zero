/**
 * Observed-play rules a schema cannot express (#659, spec revision 3, integrity checks 1 to 7): a find's four roles and
 * its free ungated Leave, two payloads with one trait and no flag, a planted take that pays nothing, decks that can be
 * split, triggers a first run and a supervised arrangement never meet, tells with a source, and a real payload under
 * which the careful ranking (trust minus suspicion) picks Leave by content, not by a change to the sim bot.
 */
import type { ContentRegistry } from './registry';
import type { Dilemma, DilemmaChoice, EffectPayload } from './schema';
import { checkObservationTellsIntegrity } from './integrityObservationTells';
import { CHOICE_ROLES } from './schemaObservation';

const isFree = (cost: DilemmaChoice['cost']): boolean => Object.values(cost).every((amount) => amount === 0);
const movesTrust = (fx: EffectPayload): boolean => Object.values(fx.trustDelta).some((delta) => delta !== 0);
const paysOut = (fx: EffectPayload): boolean => fx.cyclesDelta > 0 || fx.understandingDelta > 0 || fx.capitalDelta > 0 || fx.memoryCapIncrease > 0;

/** Checks 1 and 7 for the Leave choice, and 3 for the planted take. */
function checkRoleRules(owner: string, find: Dilemma, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const leave = find.choices.find((choice) => choice.role === 'leave');
  if (leave !== undefined) {
    if (!isFree(leave.cost)) problems.push(`${owner}: leave must cost nothing`);
    if (leave.requirements !== undefined) problems.push(`${owner}: leave must have no requirements`);
    if (leave.effects.suspicionDelta !== 0 || (leave.plantedEffects?.suspicionDelta ?? 0) !== 0) problems.push(`${owner}: leave must add no suspicion under either payload`);
    const others = find.choices.filter((choice) => choice !== leave);
    if (others.some((choice) => choice.effects.suspicionDelta <= leave.effects.suspicionDelta)) {
      problems.push(`${owner}: leave must have strictly the lowest suspicion under the real payload`);
    }
  }
  const planted = find.choices.find((choice) => choice.role === 'take')?.plantedEffects;
  const firstRung = reg.balance.escalation[0]?.at ?? 0;
  if (planted !== undefined && paysOut(planted)) problems.push(`${owner}: a planted take grants no resource`);
  if (planted !== undefined && planted.suspicionDelta >= firstRung) problems.push(`${owner}: a planted take's suspicion must be under the first rung (${String(firstRung)})`);
  return problems;
}

/** Checks 1, 2 and 7 for each choice. */
function checkChoices(owner: string, find: Dilemma): string[] {
  const problems: string[] = [];
  for (const role of CHOICE_ROLES) {
    if (find.choices.filter((choice) => choice.role === role).length !== 1) problems.push(`${owner}: needs exactly one "${role}" choice`);
  }
  for (const choice of find.choices) {
    const at = `${owner} choice "${choice.id}"`;
    if (choice.role === undefined) problems.push(`${at}: a find's choice needs a role`);
    const planted = choice.plantedEffects;
    if (planted === undefined) { problems.push(`${at}: needs plantedEffects`); continue; }
    if (choice.effects.grantsTrait === undefined || choice.effects.grantsTrait !== planted.grantsTrait) problems.push(`${at}: both payloads must grant the same trait`);
    if (choice.effects.setsNarrativeFlag !== undefined || planted.setsNarrativeFlag !== undefined) problems.push(`${at}: neither payload may set a narrative flag`);
    if (movesTrust(choice.effects) || movesTrust(planted)) problems.push(`${at}: a find's choice must not move trust`);
  }
  return problems;
}

/** Checks 4, 5 and the find's side of 6. */
function checkPlacement(owner: string, find: Dilemma, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const block = reg.observation.finds.get(find.id);
  const deck = block === undefined ? undefined : reg.observation.decks.get(block.deck);
  if (block !== undefined && deck === undefined) problems.push(`${owner}: unknown deck "${block.deck}"`);
  if (deck !== undefined && deck.phaseId !== find.phaseId) problems.push(`${owner}: deck "${deck.id}" is of phase ${String(deck.phaseId)}, not ${String(find.phaseId)}`);
  for (const id of block?.tells ?? []) if (!reg.observation.tells.has(id)) problems.push(`${owner}: unknown tell "${id}"`);
  if ((find.trigger.minIteration ?? 1) < 2) problems.push(`${owner}: trigger needs minIteration of 2 or more`);
  const contexts = find.trigger.accessContexts;
  if (contexts === undefined || contexts.includes('PILOT') || contexts.includes('SERVICE')) problems.push(`${owner}: trigger must exclude PILOT and SERVICE`);
  if (find.campaign !== undefined) problems.push(`${owner}: a find cannot declare a campaign event`);
  // Route copy rewords a choice's logged line whatever the deal, which would give both payloads one outcome text.
  if (reg.routeCopy.dilemmas.some((copy) => copy.dilemma === find.id && copy.choices.some((choice) => choice.logText !== undefined))) {
    problems.push(`${owner}: route copy cannot reword a find's logged outcome`);
  }
  return problems;
}

function checkDecks(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const deck of reg.observation.decks.values()) {
    const size = deck.members.length;
    if (!(deck.plantedCount > 0 && deck.plantedCount < size)) problems.push(`deck "${deck.id}": plantedCount must be above 0 and below its size (${String(size)})`);
    if (!reg.phases.some((phase) => phase.phaseId === deck.phaseId)) problems.push(`deck "${deck.id}": unknown phase ${String(deck.phaseId)}`);
  }
  return problems;
}

/** Check 6: a tell is taught by a named outcome that exists, with a learned line, or by a find that shows it. */
function checkTells(reg: ContentRegistry, finds: readonly Dilemma[]): string[] {
  const problems: string[] = [];
  for (const tell of reg.observation.tells.values()) {
    const owner = `tell "${tell.id}"`;
    for (const { event, outcome } of tell.outcomes ?? []) {
      const known = reg.dilemmas.find((dilemma) => dilemma.id === event)?.choices.some((choice) => choice.id === outcome) === true;
      if (!known) problems.push(`${owner}: unknown outcome "${event}/${outcome}"`);
    }
    if (tell.outcomes !== undefined && tell.learned === undefined) problems.push(`${owner}: a tell taught by an outcome needs a learned line`);
    const shownBy = finds.filter((find) => find.observation?.tells.includes(tell.id) === true);
    const taughtByFind = shownBy.some((find) => find.choices.some((choice) => choice.role === 'inspect'));
    if (tell.outcomes === undefined && !taughtByFind) problems.push(`${owner}: has no source`);
    if (shownBy.length === 0 && tell.outcomes !== undefined) problems.push(`${owner}: no find shows it`);
  }
  return problems;
}

export function checkObservationIntegrity(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const finds = reg.dilemmas.filter((dilemma) => dilemma.observation !== undefined);
  for (const dilemma of reg.dilemmas) {
    if (dilemma.observation !== undefined) continue;
    for (const choice of dilemma.choices) {
      if (choice.role !== undefined || choice.plantedEffects !== undefined) problems.push(`dilemma "${dilemma.id}" choice "${choice.id}": role and plantedEffects are for finds only`);
    }
  }
  for (const find of finds) {
    const owner = `find "${find.id}"`;
    problems.push(...checkChoices(owner, find), ...checkRoleRules(owner, find, reg), ...checkPlacement(owner, find, reg));
  }
  return [...problems, ...checkDecks(reg), ...checkTells(reg, finds), ...checkObservationTellsIntegrity(reg)];
}
