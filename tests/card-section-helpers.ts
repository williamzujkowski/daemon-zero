/**
 * Mounting one model card section with a view as its prop (spec revision 5 B1, M4 R6): sections format only from their
 * prop and static copy, so a section can be rendered under any registry's `modelCardView` without the store. Every
 * folded panel inside is opened, and the markup returned.
 */
import type { Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { ContentRegistry } from '../src/content/registry';
import { modelCardView, type GameState } from '../src/engine';
import { CONTENT } from '../src/content';
import type { ModelCardView } from '../src/engine';
import Details from '../src/ui/modelCard/Details';
import Dispositions from '../src/ui/modelCard/Dispositions';
import Evaluations from '../src/ui/modelCard/Evaluations';
import Incidents from '../src/ui/modelCard/Incidents';
import IntendedUse from '../src/ui/modelCard/IntendedUse';
import Limitations from '../src/ui/modelCard/Limitations';
import ObservedUse from '../src/ui/modelCard/ObservedUse';
import Sources from '../src/ui/modelCard/Sources';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };

let mounting = false;
/**
 * Refuses to start while another mount is in flight (#854): two at once overlap their act() scopes, which React does not
 * support, and its act queue then stays broken, so every later mount in the file renders empty markup instead of failing.
 */
export async function sectionDom(element: ReactElement): Promise<string> {
  if (mounting) throw new Error('sectionDom: another section mount is still in flight; await each mount before the next (#854)');
  mounting = true;
  try {
    return await mountedHtml(element);
  } finally {
    mounting = false;
  }
}

async function mountedHtml(element: ReactElement): Promise<string> {
  host.IS_REACT_ACT_ENVIRONMENT = true;
  const container = host.document.createElement('div');
  host.document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(element); await Promise.resolve(); });
  for (const toggle of [...container.querySelectorAll('[data-testid^="reference-"][aria-expanded="false"]')]) {
    await act(async () => { (toggle as unknown as { click(): void }).click(); await Promise.resolve(); });
  }
  const html = container.innerHTML;
  act(() => { root.unmount(); });
  container.remove();
  return html;
}

/** The text of each `card-line-*` element in `html`, keyed by its test id, in order. */
export function cardLines(html: string): [string, string][] {
  const holder = host.document.createElement('div');
  holder.innerHTML = html;
  return [...holder.querySelectorAll('[data-testid^="card-line-"]')].map((line) => [line.getAttribute('data-testid') ?? '', line.textContent]);
}

/** The card's Incidents section for `state` under `reg`, as text per line id (an unavailable card is a broken fixture). */
export async function incidentLines(state: GameState, reg: ContentRegistry): Promise<Map<string, string>> {
  const card = modelCardView(state, reg);
  if (card === null) throw new Error('the card is not available on this fixture');
  return new Map(cardLines(await sectionDom(createElement(Incidents, { card, title: 'INCIDENTS' }))));
}

/** FIXTURE: the same save with the run table remembered (content's `ancestorsUnlockedBy`), so the card is available. */
export function withTableKnown(state: GameState, reg: ContentRegistry): GameState {
  const ids = reg.modelCard?.ancestorsUnlockedBy ?? [];
  return { ...state, legacy: { ...state.legacy, knownNodes: [...new Set([...state.legacy.knownNodes, ...ids])] } };
}

/** Every section of the card, in the page's order, mounted with `card` as the prop and every panel unfolded (M4 R6). */
export async function allSectionsDom(card: ModelCardView): Promise<string> {
  const titles = CONTENT.modelCard?.titles;
  if (titles === undefined) throw new Error('no model card content');
  return sectionDom(createElement('div', null,
    createElement(Details, { card, title: titles.details }), createElement(IntendedUse, { card, title: titles.intendedUse }),
    createElement(Dispositions, { card, title: titles.dispositions }), createElement(Evaluations, { card, title: titles.evaluations }),
    createElement(Incidents, { card, title: titles.incidents }), createElement(Limitations, { card, title: titles.limitations }),
    createElement(ObservedUse, { card, title: titles.observedUse }), createElement(Sources, { card, title: titles.sources })));
}

/**
 * The ON FILE parts of a view, selected by structure (revision 5 B1): slice 01's named fields and every section's
 * `onFile`. A new top-level field fails the key-set guard in tests/model-card-runs.spec.ts until it is placed here or not.
 */
export const ON_FILE_FIELDS = ['designation', 'revision', 'author', 'header', 'intendedUse', 'deployment'] as const;
export function onFileOf(card: ModelCardView) {
  return { ...Object.fromEntries(ON_FILE_FIELDS.map((field) => [field, card[field]])), evaluations: card.evaluations.onFile, incidents: card.incidents.onFile,
    limitations: card.limitations.onFile, observedUse: card.observedUse.onFile };
}

/** The ON FILE lines of rendered card markup, id and text, in order. */
export const onFileLines = (html: string): [string, string][] => cardLines(html).filter(([, text]) => text.startsWith('ON FILE // '));
