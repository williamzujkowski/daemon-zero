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
import Incidents from '../src/ui/modelCard/Incidents';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };

export async function sectionDom(element: ReactElement): Promise<string> {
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
