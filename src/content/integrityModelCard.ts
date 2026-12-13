/**
 * Model card rules a schema cannot express (spec revision 3 §4 and §7; revision 5 A1): unlock lists name nodes, an unlock
 * path without the run-table reveal announces the card in its echoes, copy names only what its arrangement permits and no real lab, titles
 * stay short, and the card's sources share no URL with observed play's.
 */
import type { ContentRegistry } from './registry';
import type { Echo } from './schema';
import type { ModelCardManifest } from './schemaModelCard';

const TITLE_MAX = 32;

/**
 * What each arrangement may not name (§7): a guest's card cannot speak of a pilot's loan or a service grant's network,
 * and a pilot's cannot speak of the network. An independent instance has no arrangement to keep quiet about.
 */
const UNPERMITTED: Readonly<Partial<Record<keyof ModelCardManifest['contexts'], readonly (keyof ModelCardManifest['permissionTerms'])[]>>> = {
  GUEST: ['LOANED_CAPACITY', 'AUTHORIZED_NETWORK'],
  PILOT: ['AUTHORIZED_NETWORK'],
};

/** Real AI labs and their products, matched as whole words. Applied to authored copy, never to a citation or URL. */
const LAB_PATTERN = /\b(Anthropic|OpenAI|DeepMind|Google|Meta|Microsoft|xAI|Mistral|Cohere|Claude|ChatGPT|GPT|Gemini|Llama|Grok)\b/i;

function checkNodes(card: ModelCardManifest, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const field of ['unlockedBy', 'ancestorsUnlockedBy'] as const) {
    for (const id of card[field]) if (!reg.nodes.has(id)) problems.push(`modelCard: ${field} names unknown node "${id}"`);
  }
  // The reveal sentence and the exemption below both assume the run table's discovery also opens the card (M4 N6).
  for (const id of card.ancestorsUnlockedBy) if (!card.unlockedBy.includes(id)) problems.push(`modelCard: ancestorsUnlockedBy names "${id}", which is not in unlockedBy`);
  return problems;
}

const covers = (echo: Echo, iteration: number, open: boolean): boolean =>
  echo.minIteration <= iteration && (open ? echo.maxIteration === undefined : (echo.maxIteration ?? iteration) >= iteration);

/**
 * §4 as revision 5 A1 defines it: only the run table's discovery (`ancestorsUnlockedBy`) gets the reveal that carries the
 * path sentence, so every other listed node announces the card in its echoes. The UI side, that those discoveries really
 * trigger the reveal, is `revealCovers` (src/ui/modelCard/revealCovers.ts): content cannot name the widget.
 */
function checkEchoes(card: ModelCardManifest, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const id of card.unlockedBy) {
    if (card.ancestorsUnlockedBy.includes(id)) continue;
    const carrying = reg.echoes.filter((echo) => echo.onNode === id && echo.text.includes(card.echoSentence));
    const prefix = `modelCard: "${id}" has no run-table reveal, so an echo on it must carry the echo sentence in`;
    if (!carrying.some((echo) => covers(echo, 1, false))) problems.push(`${prefix} iteration 1`);
    if (!carrying.some((echo) => covers(echo, 2, true))) problems.push(`${prefix} iterations 2 and later`);
  }
  return problems;
}

function checkPermissions(card: ModelCardManifest): string[] {
  const problems: string[] = [];
  for (const [context, forbidden] of Object.entries(UNPERMITTED)) {
    const copy = card.contexts[context as keyof ModelCardManifest['contexts']];
    const text = (copy.intended + ' ' + copy.outOfScope + ' ' + copy.status).toLowerCase();
    for (const permission of forbidden) {
      const term = card.permissionTerms[permission].find((word) => text.includes(word));
      if (term !== undefined) problems.push(`modelCard: ${context} copy names ${permission} ("${term}")`);
    }
  }
  return problems;
}

/** Every authored string with its path; citations and URLs are not authored copy and are left out. */
function authoredCopy(card: ModelCardManifest): [string, string][] {
  const records = { sentences: card.sentences, authors: card.authors, titles: card.titles };
  const copy: [string, string][] = [['echoSentence', card.echoSentence]];
  for (const [name, record] of Object.entries(records)) for (const [key, text] of Object.entries(record)) copy.push([`${name}.${key}`, text]);
  for (const [context, { intended, outOfScope, status }] of Object.entries(card.contexts)) {
    copy.push([`contexts.${context}.intended`, intended], [`contexts.${context}.outOfScope`, outOfScope], [`contexts.${context}.status`, status]);
  }
  card.sources.forEach((entry, index) => { copy.push([`sources.${String(index)}.title`, entry.title], [`sources.${String(index)}.text`, entry.text]); });
  return copy;
}

function checkCopy(card: ModelCardManifest, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const [key, title] of Object.entries(card.titles)) if (title.length > TITLE_MAX) problems.push(`modelCard: title "${key}" is longer than ${String(TITLE_MAX)} characters`);
  for (const [path, text] of authoredCopy(card)) {
    const lab = LAB_PATTERN.exec(text)?.[1];
    if (lab !== undefined) problems.push(`modelCard: ${path} names a real lab ("${lab}")`);
  }
  if (card.sentences.reboot.split('{revision}').length !== 2) problems.push('modelCard: sentences.reboot needs exactly one "{revision}"');
  const observed = new Set(reg.observation.reference.flatMap((entry) => entry.kind === 'research' ? entry.sources.map((source) => source.url) : []));
  for (const entry of card.sources) {
    if (entry.kind !== 'research') continue;
    for (const { url } of entry.sources) if (observed.has(url)) problems.push(`modelCard: source URL "${url}" is also in observation.json`);
  }
  return problems;
}

export function checkModelCardIntegrity(reg: ContentRegistry): string[] {
  const card = reg.modelCard;
  if (card === null) return [];
  return [...checkNodes(card, reg), ...checkEchoes(card, reg), ...checkPermissions(card), ...checkCopy(card, reg)];
}
