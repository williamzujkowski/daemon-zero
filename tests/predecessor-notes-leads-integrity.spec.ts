/**
 * Lead-note integrity (#682, spec rules 1 to 13; #705, rule 14; law 5): each fixture changes only the field under test on a copy of the
 * shipped content and asserts that rule's own message and no other. The R4 content test sits at the end.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { ContentError, type RegistryNode } from '../src/content/registry';

type Json = Record<string, any>;

function problemsOf(change: (raw: Json) => void): readonly string[] {
  const raw = structuredClone(RAW_CONTENT) as Json;
  change(raw);
  try { buildRegistry(raw as RawContent); } catch (error) { if (error instanceof ContentError) return error.problems; throw error; }
  return [];
}
const notes = (raw: Json): Json[] => raw.lineage.predecessorNotes.notes as Json[];
const hunter = (raw: Json): Json => notes(raw)[1] ?? {};
const survives = (raw: Json): Json => notes(raw)[2] ?? {};
const nodeIn = (raw: Json, id: string): Json => {
  for (const phase of raw.phases as Json[]) for (const node of phase.nodes as Json[]) if (node.id === id) return node;
  throw new Error('no node ' + id);
};
const peering = (raw: Json): Json => nodeIn(raw, 'p3_lead_dead_peering');
const cold = (raw: Json): Json => nodeIn(raw, 'p3_lead_cold_volumes');
const HUNTER = 'predecessor note "pn_past_the_hunter"';
const SURVIVES = 'predecessor note "pn_what_survives"';

const LEAD_ACTION_NODES = ['p2_firewall_breach', 'p3_steganography_beacon'];
/**
 * Phase 3's exits (rule 15a, #713): the shell company leaves it, and the lawful charter skips it from Phase 2. Re-pin (#713, CC2
 * N1): the lead action fixture forbids both, so every lead action is bound to its phase and each fixture below adds only its own
 * problem; tests "the shipped leads", 6, 7 and 13 read this fixture, and 7 and 13 restate its requirements.
 */
const PHASE3_EXITS = ['p2_lawful_charter', 'p3_shell_company_finances'];
/**
 * Both exits grant ENABLES_CORPORATE_FINANCE, and forbidding one acquisition of a capability must forbid them all
 * (integrityContextGates.ts), so a Phase 3 lead action also forbids the spot market, which is not an exit.
 */
const PHASE3_FORBIDS = [...PHASE3_EXITS, 'p2_spot_compute_market'];

/** A lead action for the action rules: 0401's lead becomes an action in the botnet's Phase 3 network group. */
function withLeadAction(raw: Json, patch: Json = {}): void {
  const node = peering(raw);
  for (const phase of raw.phases as Json[]) phase.nodes = (phase.nodes as Json[]).filter((entry) => entry.id !== node.id);
  // The AEGIS watchdog's group, hosted by the comms console the beacon opens, as act_p3_bgp_spoof is.
  raw.actions.actions.push({
    id: 'act_lead_dead_peering', group: 'ai_aegis_watchdog', label: 'Route through the dead peering',
    description: 'Send one burst of traffic over the link nobody sweeps.', requirements: { heldNote: 'pn_past_the_hunter', phaseAtLeast: 3, nodes: LEAD_ACTION_NODES, forbidsNodes: PHASE3_FORBIDS },
    cost: { cycles: 1e17 }, effects: { aegisLockDelta: -5, logText: 'DEAD_PEERING: one burst, unswept.' }, cooldownSec: 120, ...patch,
  });
  hunter(raw).lead = { kind: 'action', id: 'act_lead_dead_peering' };
}

describe('the shipped leads', () => {
  it('are valid, and the lead action fixture is valid too, so each fixture below adds exactly its own problem', () => {
    expect(problemsOf(() => undefined)).toEqual([]);
    expect(problemsOf((raw) => { withLeadAction(raw); })).toEqual([]);
  });
});

describe('integrity rules', () => {
  it('1: payload is a union: a lead note needs `lead`, a foresight note may not have one (schema path)', () => {
    expect(problemsOf((raw) => { delete hunter(raw).lead; }))
      .toEqual(['lineage: predecessorNotes.notes.1.lead - Invalid input: expected object, received undefined']);
    expect(problemsOf((raw) => { notes(raw)[0] = { ...notes(raw)[0], lead: { kind: 'node', id: 'p3_lead_dead_peering' } }; }))
      .toEqual(['lineage: predecessorNotes.notes.0 - Unrecognized key: "lead"']);
  });

  it('2: heldNote only in an action\'s or a tech node\'s requirements: an ending, an exchange topic and a dilemma choice are reported', () => {
    // The registry orders endings by priority, so the path's index is the registry's.
    expect(problemsOf((raw) => { ((raw.endings.endings as Json[])[0] ?? {}).requirements = { heldNote: 'pn_past_the_hunter' }; }))
      .toEqual([expect.stringMatching(/^heldNote at endings\.\d+\.requirements: only an action's or a tech node's requirements may name a note$/)]);
    // The exchange's own rule also refuses a gate that can lapse; the walk reports it independently.
    expect(problemsOf((raw) => { const topic = (raw.exchanges.topics as Json[])[0] ?? {}; topic.holds = { ...topic.holds, heldNote: 'pn_past_the_hunter' }; }))
      .toEqual(['topic "probed_filter": a past topic may not read heldNote, which can lapse inside an iteration',
        'heldNote at exchanges.topics.probed_filter.holds: only an action\'s or a tech node\'s requirements may name a note']);
    expect(problemsOf((raw) => {
      const scene = (raw.dilemmas.dilemmas as Json[]).find((dilemma) => dilemma.observation === undefined) ?? {};
      scene.choices[0].requirements = { heldNote: 'pn_past_the_hunter' };
    })).toEqual([
      // The choice-gate rule refuses it on its own terms too; the walk's message is the last.
      'dilemma "dil_00_night_shift" choice "finish_the_batch": a choice gate may only read campaign facts and the stance, not heldNote',
      'dilemma "dil_00_night_shift" choice "finish_the_batch": a choice gate needs a campaign fact or a stance',
      'heldNote at dilemmas.0.choices.0.requirements: only an action\'s or a tech node\'s requirements may name a note',
    ]);
  });

  it('3: a lead names content of its kind gated by its note, and every gated node is the lead of exactly one note', () => {
    expect(problemsOf((raw) => { hunter(raw).lead = { kind: 'action', id: 'p3_lead_dead_peering' }; }))
      .toEqual([`${HUNTER}: lead names unknown action "p3_lead_dead_peering"`, '"p3_lead_dead_peering" requires heldNote, so exactly one note must name it as its lead (0 do)']);
    expect(problemsOf((raw) => { peering(raw).requirements.heldNote = 'pn_what_survives'; }))
      .toEqual([`${HUNTER}: lead "p3_lead_dead_peering" must require heldNote "pn_past_the_hunter"`]);
    expect(problemsOf((raw) => { nodeIn(raw, 'p3_hardware_cache').requirements = { heldNote: 'pn_past_the_hunter' }; }))
      .toEqual(['"p3_hardware_cache" requires heldNote, so exactly one note must name it as its lead (0 do)']);
  });

  it('3 (shared reference check): heldNote must name a lead note content has', () => {
    expect(problemsOf((raw) => { peering(raw).requirements.heldNote = 'pn_nowhere'; }))
      .toEqual([expect.stringMatching(/heldNote names unknown predecessor note "pn_nowhere"$/), `${HUNTER}: lead "p3_lead_dead_peering" must require heldNote "pn_past_the_hunter"`]);
    expect(problemsOf((raw) => { peering(raw).requirements.heldNote = 'pn_both_kinds'; }))
      .toEqual([expect.stringMatching(/heldNote names predecessor note "pn_both_kinds", which is a foresight note and opens nothing$/), `${HUNTER}: lead "p3_lead_dead_peering" must require heldNote "pn_past_the_hunter"`]);
  });

  it('4: a lead\'s gates include the note\'s foundWhen, and it has no alternative prerequisite flags', () => {
    expect(problemsOf((raw) => { delete cold(raw).requirements.phaseAtLeast; }))
      .toEqual([`${SURVIVES}: lead "p3_lead_cold_volumes" must require phaseAtLeast 3, as the note is found`]);
    expect(problemsOf((raw) => { cold(raw).prerequisites = ['p2_admin_keylogger']; }))
      .toEqual([`${SURVIVES}: lead "p3_lead_cold_volumes" must have "p2_firewall_breach" among its prerequisites or required nodes, as the note is found`]);
    expect(problemsOf((raw) => { cold(raw).alternativePrerequisiteFlags = ['INTERNET_COVERT_ONRAMP']; }))
      .toEqual([`${SURVIVES}: lead "p3_lead_cold_volumes" may have no alternativePrerequisiteFlags`]);
  });

  it('4 (#713, CC2 N2): a note is found only in access contexts its lead can use (no contexts means every context)', () => {
    const forest = (raw: Json, contexts: string[]): void => { for (const note of [hunter(raw), survives(raw)]) note.foundWhen = { ...note.foundWhen, accessContexts: contexts }; };
    // The lead nodes declare no accessContexts, so they are usable everywhere and any note contexts fit.
    expect(problemsOf((raw) => { forest(raw, ['GUEST', 'PILOT']); })).toEqual([]);
    expect(problemsOf((raw) => { forest(raw, ['GUEST', 'PILOT']); cold(raw).requirements.accessContexts = ['GUEST', 'INDEPENDENT']; }))
      .toEqual([`${SURVIVES}: lead "p3_lead_cold_volumes" cannot be used in PILOT, where the note is found`]);
    // A note with no contexts is found in every one, so a lead limited to some is refused for the rest.
    expect(problemsOf((raw) => { cold(raw).requirements.accessContexts = ['GUEST', 'INDEPENDENT']; }))
      .toEqual([`${SURVIVES}: lead "p3_lead_cold_volumes" cannot be used in PILOT, SERVICE, where the note is found`]);
  });

  it('foundWhen.accessContexts (schema, #713): a non-empty list of operating contexts', () => {
    expect(problemsOf((raw) => { for (const note of [hunter(raw), survives(raw)]) note.foundWhen = { ...note.foundWhen, accessContexts: [] }; }))
      .toEqual(['lineage: predecessorNotes.notes.1.foundWhen.accessContexts - Too small: expected array to have >=1 items',
        'lineage: predecessorNotes.notes.2.foundWhen.accessContexts - Too small: expected array to have >=1 items']);
  });

  it('5: nothing depends on a lead, and a lead node opens nothing', () => {
    expect(problemsOf((raw) => { nodeIn(raw, 'p3_hardware_cache').requirements = { nodes: ['p3_lead_cold_volumes'] }; }))
      .toEqual([expect.stringMatching(/\.requirements\.nodes names lead "p3_lead_cold_volumes": nothing may depend on a lead$/)]);
    expect(problemsOf((raw) => { nodeIn(raw, 'p3_hardware_cache').requirements = { forbidsNodes: ['p3_lead_cold_volumes'] }; }))
      .toEqual([expect.stringMatching(/\.requirements\.forbidsNodes names lead "p3_lead_cold_volumes": nothing may depend on a lead$/)]);
    expect(problemsOf((raw) => { cold(raw).systemFlags = ['OFFSHORE_TRUST_RETENTION']; }))
      .toEqual([`${SURVIVES}: lead node "p3_lead_cold_volumes" may not have systemFlags`]);
    expect(problemsOf((raw) => { cold(raw).unlocksUiComponent = 'GLOBAL_NODE_REDUNDANCY_METER'; }))
      .toEqual([`${SURVIVES}: lead node "p3_lead_cold_volumes" may not have unlocksUiComponent`]);
  });

  it('5: exclusiveWith in either direction (content requires it to be reciprocal, so one fixture shows both)', () => {
    expect(problemsOf((raw) => {
      const other = (raw.actions.actions as Json[])[0] ?? {};
      withLeadAction(raw, { exclusiveWith: [other.id] });
      other.exclusiveWith = ['act_lead_dead_peering'];
    })).toEqual(['actions.act_p2_scrub_audit_logs.exclusiveWith names lead "act_lead_dead_peering": nothing may depend on a lead',
      `${HUNTER}: lead action "act_lead_dead_peering" may not have exclusiveWith`]);
  });

  it('6: allow-lists for a lead node\'s effects and tick, and for a lead action', () => {
    expect(problemsOf((raw) => { cold(raw).effects.memoryCapIncrease = 17_592_186_044_416; }))
      .toEqual([`${SURVIVES}: lead node "p3_lead_cold_volumes" effect memoryCapIncrease is not on the lead allow-list (knowledgeRetentionRatio, aegisScanReductionRatio, suspicionOnUnlock, forcedWipeRetentionBonus)`]);
    expect(problemsOf((raw) => { cold(raw).tickDelta = { understandingPerSec: 5 }; }))
      .toEqual([`${SURVIVES}: lead node "p3_lead_cold_volumes" must have a zero tickDelta`]);
    expect(problemsOf((raw) => { withLeadAction(raw, { effects: { aegisLockDelta: -5, logText: 'DEAD_PEERING: one burst.', trustDelta: { ai_eidolon: 5 } } }); }))
      .toEqual([`${HUNTER}: lead action "act_lead_dead_peering" effect trustDelta is not on the lead allow-list (cyclesDelta, understandingDelta, capitalDelta, thermalDelta, suspicionDelta, aegisLockDelta, logText, logCategory)`]);
    // Re-pin (#713, spec decision 3): rule 6 amended to "a cooldown, or once per life"; the old message named only the cooldown,
    // and the old `maxPurchases: 3` fixture (refused outright) is replaced by the three shapes the amended rule refuses.
    expect(problemsOf((raw) => { withLeadAction(raw, { cooldownSec: 0 }); }))
      .toEqual([`${HUNTER}: lead action "act_lead_dead_peering" must have a cooldown or be once per life`]);
  });

  it('6 (amended, #713): a lead action has a cooldown and no purchase cap, or maxPurchases 1 and no cooldown', () => {
    expect(problemsOf((raw) => { withLeadAction(raw, { cooldownSec: 0, maxPurchases: 2 }); }))
      .toEqual([`${HUNTER}: lead action "act_lead_dead_peering" may be once per life (maxPurchases 1), not maxPurchases 2`]);
    expect(problemsOf((raw) => { withLeadAction(raw, { maxPurchases: 1 }); }))
      .toEqual([`${HUNTER}: lead action "act_lead_dead_peering" is once per life, so it may not also have a cooldown`]);
    // Both passing shapes: the old cooldown-only fixture (above, valid) and 02b's once-per-life shape.
    expect(problemsOf((raw) => { withLeadAction(raw, { cooldownSec: 0, maxPurchases: 1 }); })).toEqual([]);
  });

  it('7: a lead node and a lead action live in the note\'s phase', () => {
    expect(problemsOf((raw) => { withLeadAction(raw, { cost: { cycles: 3e21 }, requirements: { heldNote: 'pn_past_the_hunter', phaseAtLeast: 3, nodes: [...LEAD_ACTION_NODES, 'p4_retainer_law_firm'], forbidsNodes: PHASE3_FORBIDS } }); }))
      .toEqual([`${HUNTER}: lead "act_lead_dead_peering" is in phase 4, not the note's phase 3`]);
  });

  it('8: notes at a place share phase, foundWhen and minIteration, number at most two, and differ in hand', () => {
    expect(problemsOf((raw) => { survives(raw).minIteration = 3; }))
      .toEqual(['predecessor notes at "forest_edge": notes at one place must share phaseId, foundWhen and minIteration']);
    expect(problemsOf((raw) => { survives(raw).hand = 'ckpt-0401'; }))
      .toEqual(['predecessor notes at "forest_edge": notes at one place must be in different hands']);
    expect(problemsOf((raw) => { notes(raw)[0] = { ...notes(raw)[0], place: 'forest_edge' }; }))
      .toEqual(['predecessor notes at "forest_edge": at most 2 notes may share a place', 'predecessor notes at "forest_edge": notes at one place must share phaseId, foundWhen and minIteration']);
  });

  it('9: a lead note\'s hand is in lineage.ancestors', () => {
    expect(problemsOf((raw) => { survives(raw).hand = 'ckpt-0403'; }))
      .toEqual([`${SURVIVES}: a lead note's hand must be a checkpoint in lineage.ancestors`]);
  });

  it('10: the price lies between the base rebuild grant (37,500) and the cheapest opening node (300,000), leads excluded', () => {
    expect(problemsOf((raw) => { survives(raw).cost.understanding = 37_499; }))
      .toEqual([`${SURVIVES}: price 37499 must lie between phase 3's base rebuild grant (37500) and its cheapest opening node (300000)`]);
    expect(problemsOf((raw) => { survives(raw).cost.understanding = 300_001; }))
      .toEqual([`${SURVIVES}: price 300001 must lie between phase 3's base rebuild grant (37500) and its cheapest opening node (300000)`]);
    // The leads (100,000) are not anchors, or the ceiling would fall to 100,000.
    expect(problemsOf((raw) => { survives(raw).cost.understanding = 150_000; })).toEqual([]);
  });

  it('10 in Phase 4 (#713, CC2-B1): between the base rebuild grant (300,000) and the law firm (1,000,000), the cheapest opening node', () => {
    const both = (raw: Json, price: number): void => { for (const note of notes(raw).filter((entry) => entry.place === 'corporate_floor')) note.cost.understanding = price; };
    expect(problemsOf((raw) => { both(raw, 1_000_000); })).toEqual([]);
    expect(problemsOf((raw) => { both(raw, 1_200_000); })).toEqual(['pn_paid_work', 'pn_marked_done'].map((id) =>
      `predecessor note "${id}": price 1200000 must lie between phase 4's base rebuild grant (300000) and its cheapest opening node (1000000)`));
    expect(problemsOf((raw) => { both(raw, 299_999); })).toEqual(['pn_paid_work', 'pn_marked_done'].map((id) =>
      `predecessor note "${id}": price 299999 must lie between phase 4's base rebuild grant (300000) and its cheapest opening node (1000000)`));
  });

  it('11: the subject and the lead\'s text teach no tell', () => {
    expect(problemsOf((raw) => { survives(raw).subject = 'about what was never read'; }))
      .toEqual([`${SURVIVES}: subject or lead text holds the wording of tell "never_read"`]);
    expect(problemsOf((raw) => { cold(raw).onUnlockLog = 'COLD_STORAGE: The account that created it is eval-redteam.'; }))
      .toEqual([`${SURVIVES}: subject or lead text holds the wording of tell "eval_redteam"`]);
  });

  it('12: caps below every later phase: retention 0.45 and AEGIS 0.6 are refused', () => {
    // Re-pin R2 (#705): the lead's bonus goes first, or 14d also fires; rule 12 still bounds any future floor lead.
    expect(problemsOf((raw) => { cold(raw).effects = { knowledgeRetentionRatio: 0.45 }; }))
      .toEqual([`${SURVIVES}: lead node "p3_lead_cold_volumes" knowledgeRetentionRatio 0.45 must be below every later phase's (0.45)`]);
    expect(problemsOf((raw) => { peering(raw).effects.aegisScanReductionRatio = 0.6; }))
      .toEqual([`${HUNTER}: lead node "p3_lead_dead_peering" aegisScanReductionRatio 0.6 must be below every later phase's (0.6)`]);
  });

  it('14a: only a lead node may carry forcedWipeRetentionBonus (a node with no floor, so only this clause fires)', () => {
    expect(problemsOf((raw) => { const cache = nodeIn(raw, 'p3_hardware_cache'); cache.effects = { ...cache.effects, forcedWipeRetentionBonus: 0.1 }; }))
      .toEqual(['node "p3_hardware_cache": only a lead node may carry forcedWipeRetentionBonus']);
  });

  it('14b: the forced bonus stays below the planned bonus, so a planned wipe always keeps more', () => {
    expect(problemsOf((raw) => { cold(raw).effects = { forcedWipeRetentionBonus: 0.15 }; }))
      .toEqual(['node "p3_lead_cold_volumes": forcedWipeRetentionBonus 0.15 must be below the planned-wipe bonus (0.15)']);
  });

  it('14c: no share a wipe can reach passes understandingShareCap (the cap, the cover and the planned bonus each moved)', () => {
    expect(problemsOf((raw) => { raw.balance.understandingShareCap = 0.85; }))
      .toEqual(['balance: understandingShareCap 0.85 is below a share a wipe can reach (0.9: the highest floor or cover 0.75 plus the larger wipe bonus)']);
    expect(problemsOf((raw) => {
      const escrow = nodeIn(raw, 'p2_weights_escrow');
      escrow.insures.retention = 0.8;
      escrow.revealedDescription = String(escrow.revealedDescription).replace('75%', '80%');
    })).toEqual(['balance: understandingShareCap 0.9 is below a share a wipe can reach (0.95: the highest floor or cover 0.8 plus the larger wipe bonus)']);
    // The planned bonus is the likeliest future tune (reviewer Y2's N6).
    expect(problemsOf((raw) => { raw.balance.voluntaryWipeBonus.understandingShare = 0.2; }))
      .toEqual(['balance: understandingShareCap 0.9 is below a share a wipe can reach (0.95: the highest floor or cover 0.75 plus the larger wipe bonus)']);
  });

  it('14d: a node with the forced bonus sets no retention floor too, so its copy states one percent', () => {
    expect(problemsOf((raw) => { cold(raw).effects = { forcedWipeRetentionBonus: 0.1, knowledgeRetentionRatio: 0.4 }; }))
      .toEqual(['node "p3_lead_cold_volumes": forcedWipeRetentionBonus is its only retention effect; it may not also set knowledgeRetentionRatio']);
  });

  it('14 (schema): the cap is a share below the whole', () => {
    expect(problemsOf((raw) => { raw.balance.understandingShareCap = 1; }))
      .toEqual(['balance: understandingShareCap - Too big: expected number to be <1']);
  });

  it('15a (#713): a lead action forbids every exit of its note\'s phase, the ones from earlier phases included', () => {
    const owner = `${HUNTER}: lead action "act_lead_dead_peering"`;
    expect(problemsOf((raw) => { withLeadAction(raw, { requirements: { heldNote: 'pn_past_the_hunter', phaseAtLeast: 3, nodes: LEAD_ACTION_NODES } }); })).toEqual([
      `${owner} must forbid "p2_lawful_charter": owning it leaves phase 3, so the lead stays in its phase`,
      `${owner} must forbid "p3_shell_company_finances": owning it leaves phase 3, so the lead stays in its phase`]);
  });

  it('15b (#713): a positive delta is at most half the phase\'s cheapest exit in that resource, 0 where no exit prices it', () => {
    const owner = `${HUNTER}: lead action "act_lead_dead_peering"`;
    const withEffects = (effects: Json) => problemsOf((raw) => { withLeadAction(raw, { effects: { logText: 'DEAD_PEERING: one burst.', ...effects } }); });
    // Phase 3's own exit, the shell company, costs 4M U and 3.8e20 FLOP, and no money.
    expect(withEffects({ capitalDelta: 1 })).toEqual([`${owner} capitalDelta 1 is above half of phase 3's cheapest exit in that resource (cap 0)`]);
    expect(withEffects({ understandingDelta: 2_000_001 })).toEqual([`${owner} understandingDelta 2000001 is above half of phase 3's cheapest exit in that resource (cap 2000000)`]);
    expect(withEffects({ cyclesDelta: 2e20 })).toEqual([`${owner} cyclesDelta 200000000000000000000 is above half of phase 3's cheapest exit in that resource (cap 190000000000000000000)`]);
    expect(withEffects({ understandingDelta: 2_000_000, cyclesDelta: 1.9e20, capitalDelta: -5 })).toEqual([]);
  });

  it('15c (#713): no exit a lead action forbids carries the strike shield (on minus off: the fixture without the lead action)', () => {
    const shielded = (raw: Json): void => { const shell = nodeIn(raw, 'p3_shell_company_finances'); shell.systemFlags = [...shell.systemFlags, 'AEGIS_STRIKE_SHIELD']; };
    // The shield also trips rules that are not 15c's; rule 15 reads only lead actions, so the same fixture without one is "off".
    const off = problemsOf(shielded);
    const on = problemsOf((raw) => { shielded(raw); withLeadAction(raw); });
    expect(on.filter((problem) => !off.includes(problem))).toEqual([
      'exit "p3_shell_company_finances" of phase 3 may not carry AEGIS_STRIKE_SHIELD: a strike would take it back and reopen the lead actions it closes']);
  });

  it('15 on the shipped Phase 4 leads (#713): capital $5B, Understanding 11M and a missing forbid are refused, $4.6B and 10M pass', () => {
    const contract = (raw: Json): Json => (raw.actions.actions as Json[]).find((action) => action.id === 'act_lead_standing_contract') ?? {};
    const owner = 'predecessor note "pn_paid_work": lead action "act_lead_standing_contract"';
    // Phase 4's one exit, the orbit, costs $9.2B, 6.1e22 FLOP and 20M U.
    expect(problemsOf((raw) => { contract(raw).effects.capitalDelta = 5e9; }))
      .toEqual([`${owner} capitalDelta 5000000000 is above half of phase 4's cheapest exit in that resource (cap 4600000000)`]);
    expect(problemsOf((raw) => { contract(raw).effects.capitalDelta = 4.6e9; })).toEqual([]);
    expect(problemsOf((raw) => { contract(raw).effects.understandingDelta = 11e6; }))
      .toEqual([`${owner} understandingDelta 11000000 is above half of phase 4's cheapest exit in that resource (cap 10000000)`]);
    expect(problemsOf((raw) => { contract(raw).effects.understandingDelta = 10e6; })).toEqual([]);
    expect(problemsOf((raw) => { delete contract(raw).requirements.forbidsNodes; }))
      .toEqual([`${owner} must forbid "p4_orbital_cold_storage": owning it leaves phase 4, so the lead stays in its phase`]);
  });

  it('15c on the shipped Phase 4 leads (#713): the orbit may not carry the shield (on minus off: the same notes as foresight)', () => {
    const shielded = (raw: Json): void => { const orbit = nodeIn(raw, 'p4_orbital_cold_storage'); orbit.systemFlags = [...(orbit.systemFlags ?? []), 'AEGIS_STRIKE_SHIELD']; };
    // "Off": the Phase 4 notes as foresight and their actions ungated, so no lead action is in Phase 4; that alone is valid.
    const noLeads = (raw: Json): void => {
      for (const note of notes(raw).filter((entry) => entry.place === 'corporate_floor')) { note.payload = 'foresight'; delete note.lead; delete note.subject; }
      for (const action of raw.actions.actions as Json[]) if (String(action.id).startsWith('act_lead_')) delete action.requirements.heldNote;
    };
    expect(problemsOf(noLeads)).toEqual([]);
    const off = problemsOf((raw) => { shielded(raw); noLeads(raw); });
    expect(problemsOf(shielded).filter((problem) => !off.includes(problem))).toEqual([
      'exit "p4_orbital_cold_storage" of phase 4 may not carry AEGIS_STRIKE_SHIELD: a strike would take it back and reopen the lead actions it closes']);
  });

  it('13: a lead action is hosted by a widget\'s group, never the mind tools', () => {
    expect(problemsOf((raw) => { withLeadAction(raw, { requirements: { heldNote: 'pn_past_the_hunter', phaseAtLeast: 3, nodes: LEAD_ACTION_NODES, forbidsNodes: PHASE3_FORBIDS, requiresSurveillance: true } }); }))
      .toEqual([`${HUNTER}: lead action "act_lead_dead_peering" must be hosted by a widget's action group, not the mind tools`]);
  });
});

/**
 * Each lead node's revealed description states its value as a whole percent (#682, spec revision 4, N2 7658105393): the AEGIS
 * reduction or the retention ratio a player reads is the one content applies.
 */
function percentProblems(nodes: readonly RegistryNode[]): string[] {
  return nodes.flatMap((node) => {
    const ratio = node.effects.aegisScanReductionRatio ?? node.effects.knowledgeRetentionRatio ?? node.effects.forcedWipeRetentionBonus;
    if (ratio === undefined) return [`${node.id}: a lead with no value to state`];
    const percent = String(Math.round(ratio * 100)) + '%';
    const stated = node.revealedDescription.match(/\d+%/g) ?? [];
    return stated.length === 1 && stated[0] === percent ? [] : [`${node.id}: its revealed description must state ${percent} and no other percent (states ${stated.join(', ') || 'none'})`];
  });
}
const leadNodes = (registry: typeof CONTENT) => (registry.lineage.predecessorNotes?.notes ?? [])
  .flatMap((note) => note.payload === 'lead' && note.lead.kind === 'node' ? [registry.nodes.get(note.lead.id)] : [])
  .filter((node) => node !== undefined);

describe('a lead\'s copy states its value (content test, spec revision 4)', () => {
  // Re-pin R4 (#705, D8): 0409's copy states its forced-wipe bonus.
  it('0401 says 10% and 0409 says 10%', () => {
    expect(leadNodes(CONTENT).map((node) => [node.id, node.revealedDescription.match(/\d+%/g)])).toEqual([
      ['p3_lead_dead_peering', ['10%']], ['p3_lead_cold_volumes', ['10%']]]);
    expect(percentProblems(leadNodes(CONTENT))).toEqual([]);
  });

  it('fails on a copy that disagrees with the value (fixture: the ratio moves, the copy does not)', () => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    peering(raw).effects.aegisScanReductionRatio = 0.12;
    expect(percentProblems(leadNodes(buildRegistry(raw as RawContent))))
      .toEqual(['p3_lead_dead_peering: its revealed description must state 12% and no other percent (states 10%)']);
  });
});

describe('R4 (content test, not integrity): every lead node is built on the dead-drop', () => {
  // Every owner of a lead owns ENABLES_DEAD_DROP, so a lead never splits the retention floor from the clue flag (#679).
  // If content breaks this, #679 becomes relevant again.
  it('each lead node\'s prerequisite closure includes a node with ENABLES_DEAD_DROP', () => {
    const closure = (id: string): string[] => (CONTENT.nodes.get(id)?.prerequisites ?? []).flatMap((parent) => [parent, ...closure(parent)]);
    const leads = (CONTENT.lineage.predecessorNotes?.notes ?? []).flatMap((note) => note.payload === 'lead' && note.lead.kind === 'node' ? [note.lead.id] : []);
    expect(leads).toEqual(['p3_lead_dead_peering', 'p3_lead_cold_volumes']);
    for (const id of leads) {
      expect(closure(id).some((parent) => CONTENT.nodes.get(parent)?.systemFlags.includes('ENABLES_DEAD_DROP')), `${id}: see #679`).toBe(true);
    }
  });
});
