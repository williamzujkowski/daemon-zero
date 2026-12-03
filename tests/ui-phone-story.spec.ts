// @vitest-environment happy-dom
/** Menu unread counts follow disclosed story entries in the phone's existing scroll. */
import { act } from 'react';
import { expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { gameStore } from '../src/app/session';
import { pushLog } from '../src/engine/util';
import { mountM4, setupM4Tests } from './ui-m4-helpers';

setupM4Tests();

function addLines(...lines: { text: string; category: 'LORE' | 'SYS'; merge?: string }[]) {
  act(() => { gameStore.dispatch((game) => {
    const state = { ...game };
    for (const line of lines) {
      pushLog(state, CONTENT, line.text, line.category, line.merge === undefined ? undefined : { key: line.merge, tally: true });
    }
    return { ok: true, state };
  }); });
}

it('announces unread story only, resets on history, and shows the last story after the phone pane controls', async () => {
  const view = await mountM4('tick-0', { width: 390, height: 844 });
  view.click('menu-open'); view.click('menu-kernel'); view.click('menu-close');
  expect(view.find('menu-story-count')).toBeNull();
  addLines({ text: 'Mechanical operation.', category: 'SYS' });
  expect(view.find('menu-story-count')).toBeNull();
  addLines({ text: 'First story.', category: 'LORE', merge: 'test-story' }, { text: 'A story about suspicion.', category: 'LORE' });
  expect(view.find('menu-story-count')?.textContent).toBe('2');
  expect(view.find('menu-open')?.getAttribute('aria-label')).toBe('[ MENU ] Game menu. 2 unread story lines');
  expect(view.find('menu-story-status')?.getAttribute('aria-live')).toBe('polite');
  expect(view.find('menu-story-status')?.textContent).toBe('2 unread story lines');
  expect(view.find('pane-scroll-CORE')?.lastElementChild).toBe(view.find('phone-latest-story'));
  expect(view.find('phone-latest-story')?.textContent).toBe('Audit entry unreadable.');
  view.click('menu-open'); view.click('menu-help'); view.click('menu-close');
  expect(view.find('menu-story-count')?.textContent).toBe('2');
  view.click('menu-open'); view.click('menu-kernel'); view.click('menu-close');
  expect(view.find('menu-open')?.getAttribute('aria-label')).toBe('[ MENU ] Game menu');
  addLines({ text: 'First story.', category: 'LORE', merge: 'test-story' });
  expect(view.find('menu-story-count')).toBeNull();
  expect(view.find('phone-latest-story')?.textContent).toBe('Audit entry unreadable.');
  addLines({ text: 'Another story.', category: 'LORE' });
  expect(view.find('menu-open')?.getAttribute('aria-label')).toBe('[ MENU ] Game menu. 1 unread story line');
  expect(view.find('phone-latest-story')?.textContent).toBe('Another story.');
});

it('keeps the phone cues out of the column layout', async () => {
  const view = await mountM4('tick-0');
  addLines({ text: 'A story the desktop previews.', category: 'LORE' });
  expect(view.find('menu-story-count')).toBeNull();
  expect(view.find('phone-latest-story')).toBeNull();
  expect(view.find('kernel-preview')?.textContent).toContain('A story the desktop previews.');
});
