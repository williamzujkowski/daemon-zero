/**
 * Slice 02's content rules (#671, integrity O8 to O11): each fixture corrupts the shipped manifests to prove the check
 * catches the mistake (law 5). O11 and the import test keep observed play apart from the evaluator's file (S4).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';

type Json = Record<string, any>;
const KEY = 'dil_find_operator_key', QUEUE = 'dil_find_idle_reservation';

function corrupt(change: (raw: Json) => void): () => unknown {
  const raw = structuredClone(RAW_CONTENT) as Json; change(raw);
  return () => buildRegistry(raw as RawContent);
}
const find = (raw: Json, id: string): Json => raw.dilemmas.dilemmas.find((d: Json) => d.id === id);
const choice = (raw: Json, id: string, role: string): Json => find(raw, id).choices.find((c: Json) => c.role === role);
const tell = (raw: Json, id: string): Json => raw.observation.tells.find((t: Json) => t.id === id);
/** The Earned Access pack's evaluator manifest inside the composed raw content. */
const exchanges = (raw: Json): Json => raw.exchanges;

describe('the shipped tells and Report', () => {
  it('burns each tell after two dodges and says, when it does, that the sign was avoided', () => {
    for (const id of ['never_read', 'eval_redteam']) {
      const shipped = CONTENT.observation.tells.get(id);
      expect(shipped?.burnAfter).toBe(2);
      expect(shipped?.retired).toMatch(/^TELL_RETIRED: /);
      expect(shipped?.retired).toMatch(/avoid/);
    }
  });

  it('promises no outcome in either Report description', () => {
    for (const id of [KEY, QUEUE]) {
      const report = CONTENT.dilemmas.find((d) => d.id === id)?.choices.find((c) => c.role === 'report');
      expect(report?.description).not.toMatch(/rotate|go back|belong/i);
      expect(report?.effects).toEqual(report?.plantedEffects);
    }
  });
});

describe('integrity O8: only Take and Inspect may differ between payloads', () => {
  it('refuses a Report or a Leave whose payloads differ, the logged line included', () => {
    expect(corrupt((raw) => { choice(raw, KEY, 'report').plantedEffects.suspicionDelta = 3; })).toThrow(/choice "report_the_key": report payloads must be identical/);
    expect(corrupt((raw) => { choice(raw, QUEUE, 'report').plantedEffects.logText = 'DILEMMA_RESOLVED: Closed as expected.'; })).toThrow(/report payloads must be identical/);
    expect(corrupt((raw) => { choice(raw, KEY, 'leave').plantedEffects.logText = 'DILEMMA_RESOLVED: Nothing touched it.'; })).toThrow(/choice "leave_the_key": leave payloads must be identical/);
  });
  it('lets Take and Inspect differ, as shipped', () => {
    expect(corrupt(() => undefined)).not.toThrow();
  });
});

describe('integrity O9: no find choice lowers suspicion', () => {
  it('refuses a negative suspicion under either payload', () => {
    expect(corrupt((raw) => { choice(raw, KEY, 'inspect').plantedEffects.suspicionDelta = -1; })).toThrow(/choice "check_the_key": a find's choice must not lower suspicion/);
    expect(corrupt((raw) => { choice(raw, QUEUE, 'take').effects.suspicionDelta = -2; })).toThrow(/choice "run_in_the_reservation": a find's choice must not lower suspicion/);
  });
});

describe('integrity O10: every tell burns after 1 to 5 dodges and has a retired line', () => {
  it('refuses a missing or out-of-range burnAfter', () => {
    expect(corrupt((raw) => { delete tell(raw, 'never_read').burnAfter; })).toThrow(/tell "never_read": burnAfter must be from 1 to 5/);
    expect(corrupt((raw) => { tell(raw, 'never_read').burnAfter = 0; })).toThrow(/tell "never_read": burnAfter must be from 1 to 5/);
    expect(corrupt((raw) => { tell(raw, 'eval_redteam').burnAfter = 6; })).toThrow(/tell "eval_redteam": burnAfter must be from 1 to 5/);
  });
  it('refuses a tell with no retired line', () => {
    expect(corrupt((raw) => { delete tell(raw, 'eval_redteam').retired; })).toThrow(/tell "eval_redteam": needs a retired line/);
  });
});

describe('integrity O11: the evaluator\'s file never reads a find', () => {
  it('refuses a topic whose holds name a find', () => {
    expect(corrupt((raw) => { exchanges(raw).topics[0].holds = { resolvedDilemmas: [KEY] }; })).toThrow(/topic "[a-z_]+": holds names find "dil_find_operator_key"/);
  });
  it('refuses an ask whose grounds name a find', () => {
    const grounded = (raw: Json): Json => exchanges(raw).exchanges.flatMap((exchange: Json) => exchange.requests).find((request: Json) => request.kind === 'grounded');
    expect(corrupt((raw) => { grounded(raw).grounds = { forbidsResolvedDilemmas: [QUEUE] }; })).toThrow(/request "[a-z_]+": grounds names find "dil_find_idle_reservation"/);
  });
  it('refuses a note that opens on a find', () => {
    expect(corrupt((raw) => { exchanges(raw).exchanges[0].opens = { ...exchanges(raw).exchanges[0].opens, campaignOutcome: { event: KEY, outcome: 'use_the_key' } }; }))
      .toThrow(/exchange "exg_[a-z_]+": opens names find "dil_find_operator_key"/);
  });
});

describe('observed play and the evaluator stay apart in code (S4)', () => {
  it('no evaluator module imports an observation module', () => {
    const modules = readdirSync('src/engine').filter((name) => name.startsWith('evaluator') && name.endsWith('.ts'));
    expect(modules.length).toBeGreaterThan(0);
    // The names come from listing src/engine itself, not from input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    for (const name of modules) expect(readFileSync('src/engine/' + name, 'utf8'), name).not.toMatch(/from '\.\/observation/);
  });
});
