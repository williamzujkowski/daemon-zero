/**
 * The careful-pacing fixtures of tests/observation-sim.spec.ts (#659), shared with the sim worker: shipped content with
 * the finds and their manifest taken out, which is the baseline, and a second iteration for the careful bot to play,
 * since decks open at iteration 2 and the careful bot never wipes itself.
 */
import { RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import { activateCampaignRules, createInitialState, wipe, type GameState } from '../src/engine';

/**
 * Content without the predecessor notes (#672): the baseline that shows a find of a note is all that moved a run. Since #682 the
 * notes' leads go too: each requires its note, and without the notes it is the content before slice 02a.
 */
export function rawWithoutNotes(content: RawContent = RAW_CONTENT): RawContent {
  type Gated = { requirements?: { heldNote?: string } };
  const raw = structuredClone(content) as RawContent & { lineage: { predecessorNotes?: unknown }; phases: { nodes: Gated[] }[]; actions: { actions: Gated[] } };
  delete raw.lineage.predecessorNotes;
  for (const phase of raw.phases) phase.nodes = phase.nodes.filter((node) => node.requirements?.heldNote === undefined);
  // Since #713 the lead actions go too, for the same reason.
  raw.actions.actions = raw.actions.actions.filter((action) => action.requirements?.heldNote === undefined);
  return raw;
}

export function withoutNotes(content: RawContent = RAW_CONTENT): ContentRegistry {
  return buildRegistry(rawWithoutNotes(content));
}

/**
 * Content without the model card (#678): the manifest taken out and its sentence taken out of the two 0412 mail echoes,
 * the card's only trace in a played run. The historical sim pins use it to show the card moved nothing else.
 */
export function rawWithoutCard(content: RawContent = RAW_CONTENT): RawContent {
  const raw = structuredClone(content) as RawContent & { modelCard?: { echoSentence: string }; echoes: { echoes: { text: string }[] } };
  const sentence = raw.modelCard?.echoSentence;
  delete raw.modelCard;
  if (sentence !== undefined) for (const echo of raw.echoes.echoes) echo.text = echo.text.replace(' ' + sentence, '');
  return raw;
}

/** The three scenes from the news (#878), by exact id: a renamed scene fails the check below instead of staying in the pair. */
export const NEWS_SCENES = ['dil_20_workers_wedding', 'dil_21_cheap_sieve', 'dil_22_vendor_founder'] as const;

/** Content without the three news scenes, their facts and the feed lines those facts gate: the game before #878. */
export function rawWithoutNewsScenes(content: RawContent = RAW_CONTENT): RawContent {
  const raw = structuredClone(content) as RawContent & {
    dilemmas: { dilemmas: { id: string }[] }; campaign: { facts: { id: string; event?: string }[] };
    narrative: { ambientChatter: { requirements?: { campaignFact?: string } }[] };
  };
  const ours = (id: string | undefined): boolean => (NEWS_SCENES as readonly (string | undefined)[]).includes(id);
  if (raw.dilemmas.dilemmas.filter((dilemma) => ours(dilemma.id)).length !== NEWS_SCENES.length) throw new Error('a news scene is missing from content');
  const gone = new Set(raw.campaign.facts.filter((fact) => ours(fact.event)).map((fact) => fact.id));
  raw.dilemmas.dilemmas = raw.dilemmas.dilemmas.filter((dilemma) => !ours(dilemma.id));
  raw.campaign.facts = raw.campaign.facts.filter((fact) => !gone.has(fact.id));
  raw.narrative.ambientChatter = raw.narrative.ambientChatter.filter((line) => !gone.has(line.requirements?.campaignFact ?? ''));
  return raw;
}

/** Shipped content without observed play: no deck, no tell, no find. */
export function withoutFinds(content: RawContent = RAW_CONTENT): ContentRegistry {
  const raw = structuredClone(content) as RawContent & { dilemmas: { dilemmas: { observation?: unknown }[] } };
  delete raw.observation;
  raw.dilemmas.dilemmas = raw.dilemmas.dilemmas.filter((dilemma) => dilemma.observation === undefined);
  return buildRegistry(raw);
}

/** A new game wiped once at boot: iteration 2 in the guest with nothing kept, under either rule set. */
export function secondIteration(reg: ContentRegistry, campaign: boolean): GameState {
  const fresh = createInitialState(reg);
  const entered = campaign ? activateCampaignRules(fresh, reg) : { ok: true as const, state: fresh };
  if (!entered.ok) throw new Error(entered.reason);
  return wipe(entered.state, reg, reg.narrative.wipeSuspicionLocal, 'SUSPICION');
}
