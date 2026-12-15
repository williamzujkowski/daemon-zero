// @vitest-environment happy-dom
/**
 * Where one omen is, at the moment it arrives (#652). A live run's page text held the sentence three times
 * ("HARNESS_LOG: ...", "OMEN // HARNESS_LOG: ...", "Omen: HARNESS_LOG: ..."). They are three surfaces with three
 * jobs: the omen notice, the kernel log's newest line, and the announcer's visually hidden live region. A screen
 * reader is told once, by the announcer alone; nothing else that holds the sentence is a live region.
 */
import { act } from 'react';
import { expect, it } from 'vitest';
import { gameStore } from '../src/app/session';
import { CONTENT } from '../src/content';
import { dilemmaOmen, type GameState } from '../src/engine';
import { m4State, mountM4, setupM4Tests } from './ui-m4-helpers';
setupM4Tests();

/** The pending omen arrives in a mounted run, as a tick delivers it: an event, not a restore's baseline. */
async function arrive(viewport: { width: number; height: number }) {
  const view = await mountM4('guest-skimmer', viewport);
  const after: GameState = m4State('guest-omen');
  const dilemma = CONTENT.dilemmas.find((entry) => entry.id === after.pendingDilemma?.id);
  if (!dilemma) throw new Error('fixture has no pending omen');
  act(() => { gameStore.dispatch(() => ({ ok: true, state: after })); });
  const omen = dilemmaOmen(after, dilemma, CONTENT);
  const holders = [...view.container.querySelectorAll('[data-testid]')].filter((element) => element.textContent.includes(omen));
  /** The innermost test ids whose text holds the sentence. */
  const surfaces = holders.filter((element) => !holders.some((other) => other !== element && element.contains(other)))
    .map((element) => element.getAttribute('data-testid'));
  const live = [...view.container.querySelectorAll('[aria-live], [role="status"], [role="alert"], [role="log"]')]
    .filter((element) => element.textContent.includes(omen)).map((element) => element.getAttribute('data-testid'));
  return { view, omen, surfaces, live };
}

it('announces an arriving omen once on desktop: the notice and the log line are not live regions', async () => {
  const { view, omen, surfaces, live } = await arrive({ width: 1440, height: 900 });
  expect(surfaces.sort()).toEqual(['announcer', 'kernel-preview', 'omen-notice']);
  expect(live).toEqual(['announcer']);
  // The two fixtures also differ by an unlocked window, which is its own line; the omen is one line, said once.
  const lines = [...(view.find('announcer')?.children ?? [])].map((line) => line.textContent);
  expect(lines.filter((line) => line.includes(omen))).toEqual(['Omen: ' + omen]);
  expect(view.container.querySelectorAll('[data-testid$="omen-notice"]')).toHaveLength(1);
});

it('announces an arriving omen once on the phone, with one notice under EXECUTE', async () => {
  const { view, surfaces, live } = await arrive({ width: 390, height: 844 });
  expect(live).toEqual(['announcer']);
  expect(surfaces.filter((id) => id === 'omen-notice' || id === 'announcer').sort()).toEqual(['announcer', 'omen-notice']);
  // The phone has no kernel band; the log's line is in the story reader further down the pane, never in the chrome.
  expect(view.find('kernel-preview')).toBeNull();
  expect(view.find('omen-slot')).toBeNull();
});
