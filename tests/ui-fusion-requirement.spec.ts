// @vitest-environment happy-dom
/** The Work clue respects its actual Finance host and cost-independent access eligibility. */
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { CONTENT } from '../src/content';
import type { Action } from '../src/content/schema';
import { OperatingContextSchema } from '../src/content/schemaAssessment';
import { actionAvailable, actionCost, canAfford } from '../src/engine';
import TerminalPane from '../src/ui/TerminalPane';
import { m4State, mountState, setupM4Tests } from './ui-m4-helpers';

setupM4Tests();

const shotId = 'act_p4_q_shot';
const plantCard = 'node-p4_fusion_pilot_plant';
const generic = 'Story condition: required';

function fundedShot() {
  const action = CONTENT.actions.get(shotId);
  if (!action) throw new Error('Missing authored fusion shot');
  const state = { ...m4State('corporate-insolvent'), capital: 5e9, insolvent: false };
  expect(canAfford(state, actionCost(state, action, CONTENT), CONTENT)).toBe(true);
  expect(actionAvailable(state, action, CONTENT)).toBe(true);
  return { state, action };
}

it('shows the generic requirement when the mounted pane has no Finance area', async () => {
  const { state, action } = fundedShot();
  // A grouped pane gives its first eligible slot the workspace tabs. It still mounts the corporate
  // Work cards, but Finance is unavailable when NETWORK owns the workspace. Exercise the real provider.
  const view = await mountState(state, undefined, () => createElement(TerminalPane, { slots: ['NETWORK', 'CORP'] }));
  expect(view.find('workspace-NETWORK-work')).not.toBeNull();
  expect(view.find('workspace-CORP-finance')).toBeNull();
  expect(view.find(plantCard)?.textContent).toContain(generic);
  expect(view.find(plantCard)?.textContent).not.toContain(action.label);
});

it('keeps the generic requirement when a hypothetical shot authoring excludes the funded context', async () => {
  const { state, action } = fundedShot();
  // Every valid context is listed in the shipped definition. Change only the hypothetical authored
  // restriction, leaving the save, the Finance area and ordinary card membership valid.
  expect(new Set(action.requirements.accessContexts)).toEqual(new Set(OperatingContextSchema.options));
  expect(state.access.context).toBe('GUEST');
  const replacement: Action = { ...action, requirements: { ...action.requirements, accessContexts: ['INDEPENDENT'] } };
  expect(actionAvailable(state, replacement, CONTENT)).toBe(false);

  const getAction = CONTENT.actions.get.bind(CONTENT.actions);
  const override = vi.spyOn(CONTENT.actions, 'get').mockImplementation((id) => id === shotId ? replacement : getAction(id));
  try {
    const view = await mountState(state);
    expect(view.find('workspace-CORP-finance')).not.toBeNull();
    expect(view.find(plantCard)?.textContent).toContain(generic);
    expect(view.find(plantCard)?.textContent).not.toContain(action.label);
    view.click('workspace-CORP-finance');
    const card = view.find('action-card-' + shotId);
    expect(card?.textContent).toContain(action.label);
    expect(card?.textContent).toContain('Withdrawn under the current arrangement (guest)');
    expect(card?.textContent).not.toContain('Short by');
    view.close();
  } finally {
    override.mockRestore();
  }
});
