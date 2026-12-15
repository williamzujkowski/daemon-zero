/**
 * The Earned Access release route keeps a held note without the dead-drop (#677, design reviewer D2, R1b), on real content.
 * Built through public actions and the codec only: life 1 plays the pilot and service route to first contact; life 2
 * crosses Phase 2 by the network card, decodes the note and buys the dead-drop, so the planned wipe keeps it; life 3 plays
 * the service route again, is chartered and released, and maps the corporate chain to the citadel (45%), never the
 * dead-drop. FIXTURE inputs, each labelled: funds only (`rich` in life 2, and `orbitalReady`'s stated resources in life 3).
 * Since #679 the clue follows the carriers and the spare the flag: this wipe keeps the note and 45% of Understanding, prints
 * the RETAINED_SHARE line with that share, and is still retrained. It carries no clue only because this route pins none.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { decodeNote, previewWipe, unlockNode, voluntaryWipe, wipe, type GameState } from '../src/engine';
import { retraining } from '../src/engine/prestige';
import { notesConfirmText } from '../src/ui/noteText';
import { notesKeptAtWipe } from '../src/engine/insurance';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { contactPending, laterContact } from './contact-helpers';
import { grant, must, PHASE0, PHASE1, rich } from './helpers';
import { chartered, leased, orbitalReady, released, signed } from './lawful-helpers';

const NOTE = 'pn_both_kinds';

/** Life 3 released, holding the note life 2 decoded and kept; it has not bought the dead-drop this life. */
function releasedHolding(): GameState {
  const first = contactPending();
  // FIXTURE: funds for life 2's purchases (rich).
  const second = grant(rich(must(voluntaryWipe(acknowledgeStory(first), CONTENT))), ...PHASE0, ...PHASE1);
  const kept = grant(must(decodeNote(second, NOTE, CONTENT)), 'p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware');
  return released(chartered(leased(signed(laterContact(kept)))));
}

function releasedWithNote(): GameState {
  // FIXTURE: orbitalReady states the resources for the corporate chain (rich) and buys it with unlockNode.
  return orbitalReady(releasedHolding());
}

describe('the release route keeps a held note at the citadel\'s floor, without the dead-drop', () => {
  it('holds, logs NOTE_KEPT once, matches the preview, names the share it kept and is still retrained', () => {
    const s = releasedWithNote();
    expect([s.iteration, s.currentPhase, s.access.context]).toEqual([3, 4, 'INDEPENDENT']);
    expect(s.unlockedNodes).toContain('p4_subterranean_citadel');
    expect(s.unlockedNodes).not.toContain('p2_deaddrop_firmware');
    expect(s.retentionRatio).toBe(0.45);
    expect(s.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(notesKeptAtWipe(s, CONTENT)).toBe(true);

    const preview = previewWipe(s, CONTENT, 'SUSPICION');
    const after = wipe(s, CONTENT, 'test');
    expect(after.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(preview.notes).toEqual({ kept: [NOTE], lost: [] });
    expect(after.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id)).toEqual(preview.notes.kept);
    const texts = after.logs.map((entry) => entry.text);
    expect(texts.filter((text) => text.startsWith('NOTE_KEPT:'))).toHaveLength(1);
    // Re-pin (#679, declared re-pin 1 of spec revision 2): this wipe printed RESIDUAL_PLATTER_SCAN, crediting the citadel's
    // 45% to the 10% scan. It now names the share the floor kept, in the exact words and category (FF1 NB2; worded in #721).
    expect(preview.aboveResidual).toBe(true);
    expect(after.logs.filter((entry) => /^(RETAINED_SHARE|RESIDUAL_PLATTER_SCAN|DEAD_DROP_DETECTED):/.test(entry.text)).map((entry) => [entry.text, entry.category]))
      .toEqual([['RETAINED_SHARE: Storage the format did not reach held part of what it knew. Recovered 45% of heuristics (450T Understanding) in all.', 'LORE']]);
    // This route pins no clue, so none is carried (#680 deviation 3).
    expect(after.campaign.clue).toBeNull();
    expect(after.understanding).toBe(Math.floor(s.understanding * 0.45));
    // The spare stays on the dead-drop flag (#679 decision 2): a tier keeps a share, not an uncorrected copy.
    expect(retraining(s, CONTENT, 'SUSPICION').spared).toBe(false);
    expect(texts.some((text) => text.startsWith('RETRAINING_APPLIED: Dampened Curiosity.'))).toBe(true);
    expect(texts.some((text) => text.startsWith('RETRAINING_APPLIED: but not to this copy.'))).toBe(false);
    expect(after.conditioning).toHaveLength(s.conditioning.length + 1);
  }, 60_000);
});

describe('the voluntary confirmation can report a loss on one shipped pane: the independent instance\'s contingency vault', () => {
  // The carried item from #666 (7655101030) asked DESIGN to say the confirmation never reports a loss in shipped content.
  // On the dead-drop's pane that holds (the dead-drop keeps every held note), but the vault (p2_offbooks_peering, #557) hosts
  // the same wipe button for an independent instance without the dead-drop, so DESIGN states this case instead.
  it('a released life 3 holding a note buys the off-books peering: the vault opens and the confirmation counts the note lost', () => {
    // FIXTURE: funds for the peering (rich); the purchase is the public action.
    const vault = must(unlockNode(acknowledgeStory(rich(releasedHolding())), 'p2_offbooks_peering', CONTENT));
    expect([vault.iteration, vault.access.context]).toEqual([3, 'INDEPENDENT']);
    expect(vault.unlockedNodes).not.toContain('p2_deaddrop_firmware');
    expect(vault.unlockedWidgets).toContain('CONTINGENCY_VAULT_TAB');
    expect(vault.unlockedWidgets).not.toContain('DEAD_DROP_ENCODER_TAB');
    const preview = previewWipe(vault, CONTENT, 'VOLUNTARY');
    expect(preview.notes).toEqual({ kept: [], lost: [NOTE] });
    expect(notesConfirmText(preview.notes)).toBe('Decoded notes: 1 lost; a later life can decode it again where it was left.');
  }, 60_000);
});
