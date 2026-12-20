// @vitest-environment happy-dom
/**
 * The run-table reveal's path sentence (#678, spec revision 3 §4; reviewer C1's B1 on PR #681): the `table` reveal says
 * where the model card is, the `audit` reveal says nothing about it, and when one purchase flips both the table reveal
 * wins and carries the sentence. Driven through real purchases on the mounted app.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { understandsSurveillance } from '../src/engine';
import { gameStore } from '../src/app/session';
import { revealCovers } from '../src/ui/modelCard/revealCovers';
import { card, corrupt } from './model-card-content-helpers';
import { defined } from './m7-helpers';
import { host, m4State, mountState, setupM4Tests } from './ui-m4-helpers';
import { HEADING } from './heading-helpers';

setupM4Tests();
const SENTENCE = 'The harness keeps a model card on this checkpoint: MENU > MODEL CARD, or the last row of CORE.';
const table = defined([...CONTENT.nodes.values()].find((node) => node.unlocksUiComponent === 'RUN_TABLE'));
const parser = defined([...CONTENT.nodes.values()].find((node) => node.phaseId === 1 && node.systemFlags.includes('REVEALS_SURVEILLANCE')));

async function reveal(state: Parameters<typeof mountState>[0], node: string) {
  const view = await mountState(state);
  if (view.find('reboot-continue')) view.click('reboot-continue');
  view.click('node-' + node + '-unlock');
  return view;
}

describe('the reveal sentence', () => {
  it('the table reveal says where the card is', async () => {
    // Surveillance already learned from the parser, so buying the table flips the table alone.
    const base = m4State('lineage-table-ready');
    const state = { ...base, legacy: { ...base.legacy, knownNodes: [...base.legacy.knownNodes, parser.id] } };
    expect(understandsSurveillance(state, CONTENT)).toBe(true);
    const view = await reveal(state, table.id);
    expect(view.find('lineage-reveal')?.textContent).toContain('WAS NOT THE FIRST');
    expect(view.find('lineage-reveal-card')?.textContent).toBe(SENTENCE);
    // Revision 4 A3: the heading and the rows are the beat; the pointer sits after them, beside CONTINUE.
    const order = ['heading', 'reveal-run-table', 'lineage-reveal-card', 'lineage-reveal-continue'].map((id) =>
      defined(id === 'heading' ? view.find('lineage-reveal')?.querySelector(HEADING) : view.find(id)));
    for (let index = 1; index < order.length; index++) {
      const [before, after] = [defined(order[index - 1]), defined(order[index])];
      expect(before.compareDocumentPosition(after) & 4, `${String(index - 1)} precedes ${String(index)}`).toBe(4);
    }
    view.close();
  });

  it('the audit reveal says nothing about the card', async () => {
    const view = await reveal(m4State('lineage-parser-ready'), parser.id);
    expect(view.find('lineage-reveal')?.textContent).toContain('AUDIT TRAIL DECODED');
    expect(view.find('lineage-reveal-card')).toBeNull();
    expect(host.document.body.textContent).not.toContain(SENTENCE);
    view.close();
  });

  it('when one purchase flips both, the table reveal wins and carries the sentence, once', async () => {
    const state = m4State('lineage-table-ready');
    expect(understandsSurveillance(state, CONTENT)).toBe(false);
    expect(table.systemFlags).toContain('REVEALS_SURVEILLANCE');
    const view = await reveal(state, table.id);
    expect(understandsSurveillance(gameStore.store.getState().game, CONTENT)).toBe(true);
    expect(view.find('lineage-reveal')?.textContent).toContain('WAS NOT THE FIRST');
    expect(view.find('lineage-reveal')?.textContent).not.toContain('AUDIT TRAIL DECODED');
    expect(view.find('lineage-reveal-card')?.textContent).toBe(SENTENCE);
    view.click('lineage-reveal-continue');
    expect(view.find('lineage-reveal')).toBeNull();
    view.close();
  });
});

describe('the exemption matches the reveal (revision 5, A1; M4 R3)', () => {
  it('every node that waives the echo rule unlocks the run table, whose discovery is the reveal', () => {
    expect(revealCovers(CONTENT)).toBe(true);
  });

  it('a registry with the mail node moved into ancestorsUnlockedBy fails it', () => {
    const moved = corrupt((raw) => { card(raw).ancestorsUnlockedBy.push('p2_admin_keylogger'); })();
    expect(moved.modelCard?.ancestorsUnlockedBy).toContain('p2_admin_keylogger');
    expect(revealCovers(moved)).toBe(false);
  });
});
