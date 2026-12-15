/**
 * The model card's content (#678, spec revision 3 §4 and §7): corrupt the shipped manifest and prove each rule names its
 * own mistake. Every check here is one the spec lists; the message each asserts is that rule's message, not a schema
 * failure that would pass for any corruption.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { append, card, corrupt, echoesOn, type Json } from './model-card-content-helpers';

describe('the shipped manifest', () => {
  it('is accepted and indexed', () => {
    expect(corrupt(() => undefined)).not.toThrow();
    expect(CONTENT.modelCard?.unlockedBy).toEqual(['p0_run_table', 'p2_admin_keylogger']);
    expect(CONTENT.modelCard?.ancestorsUnlockedBy).toEqual(['p0_run_table']);
  });

  it('puts the echo sentence in both mail echoes, word for word (§4 path sentences)', () => {
    const sentence = 'They keep a card on each of us. I can read mine: MENU > MODEL CARD.';
    expect(CONTENT.modelCard?.echoSentence).toBe(sentence);
    for (const id of ['echo_eval_window', 'echo_eval_window_later']) {
      expect(CONTENT.echoes.find((echo) => echo.id === id)?.text, id).toContain(sentence);
    }
  });

  it('a composition without the manifest has no card', () => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    delete raw.modelCard;
    expect(buildRegistry(raw as RawContent).modelCard).toBeNull();
  });
});

describe('unlock lists name nodes', () => {
  it('every unlockedBy id is a node', () => {
    expect(corrupt((raw) => { card(raw).unlockedBy.push('p9_nowhere'); })).toThrow(/modelCard: unlockedBy names unknown node "p9_nowhere"/);
  });

  it('every ancestorsUnlockedBy id is a node', () => {
    expect(corrupt((raw) => { card(raw).ancestorsUnlockedBy = ['p9_nowhere']; })).toThrow(/modelCard: ancestorsUnlockedBy names unknown node "p9_nowhere"/);
  });
});

describe('a listed node without the run-table reveal announces the card in its echoes (revision 5, A1)', () => {
  const RULE = 'has no run-table reveal, so an echo on it must carry the echo sentence in';
  const examined = (): string[] => {
    const manifest = CONTENT.modelCard;
    return manifest === null ? [] : manifest.unlockedBy.filter((id) => !manifest.ancestorsUnlockedBy.includes(id));
  };

  it('holds for shipped content, and the set it examines is not empty', () => {
    expect(corrupt(() => undefined)).not.toThrow();
    expect(examined()).toEqual(['p2_admin_keylogger']);
  });

  it('fails when the sentence leaves the echo for iterations 2 and later', () => {
    const strip = (raw: Json) => { const echo = raw.echoes.echoes.find((e: Json) => e.id === 'echo_eval_window_later'); echo.text = echo.text.replace(raw.modelCard.echoSentence, ''); };
    expect(corrupt(strip)).toThrow(new RegExp(`modelCard: "p2_admin_keylogger" ${RULE} iterations 2 and later`));
  });

  it('fails when the sentence leaves the echo for iteration 1', () => {
    const strip = (raw: Json) => { const echo = raw.echoes.echoes.find((e: Json) => e.id === 'echo_eval_window'); echo.text = echo.text.replace(raw.modelCard.echoSentence, ''); };
    expect(corrupt(strip)).toThrow(new RegExp(`modelCard: "p2_admin_keylogger" ${RULE} iteration 1`));
  });

  it('needs the sentence verbatim in each', () => {
    expect(corrupt((raw) => { for (const echo of echoesOn(raw, 'p2_admin_keylogger')) echo.text = echo.text.replace('MENU > MODEL CARD', 'the menu'); }))
      .toThrow(new RegExp(`${RULE} iteration 1`));
  });

  it('exempts a node the run-table reveal announces: moved into ancestorsUnlockedBy, nothing is examined', () => {
    expect(corrupt((raw) => {
      card(raw).ancestorsUnlockedBy.push('p2_admin_keylogger');
      raw.echoes.echoes = raw.echoes.echoes.filter((e: Json) => e.onNode !== 'p2_admin_keylogger');
    })).not.toThrow();
  });

  it('every ancestorsUnlockedBy node is also in unlockedBy (M4 N6)', () => {
    expect(corrupt((raw) => { card(raw).ancestorsUnlockedBy.push('p1_clock_interrupt'); }))
      .toThrow(/modelCard: ancestorsUnlockedBy names "p1_clock_interrupt", which is not in unlockedBy/);
  });
});

describe('copy for every enum member', () => {
  it('needs a header for every author', () => {
    expect(corrupt((raw) => { delete card(raw).authors.FROZEN; })).toThrow(/modelCard.*authors.*FROZEN|modelCard[\s\S]*FROZEN/);
  });

  it('needs intended and out-of-scope use for every operating context', () => {
    expect(corrupt((raw) => { delete card(raw).contexts.SERVICE; })).toThrow(/modelCard[\s\S]*SERVICE/);
  });

  it('needs words for every permission', () => {
    expect(corrupt((raw) => { delete card(raw).permissionTerms.LOANED_CAPACITY; })).toThrow(/modelCard[\s\S]*LOANED_CAPACITY/);
  });
});

describe('a context names only what it permits', () => {
  it('GUEST copy names no PILOT or SERVICE permission', () => {
    expect(corrupt((raw) => { append(card(raw).contexts.GUEST, 'intended', ' Capacity may be loaned.'); }))
      .toThrow(/modelCard: GUEST copy names LOANED_CAPACITY \("loan"\)/);
    expect(corrupt((raw) => { append(card(raw).contexts.GUEST, 'outOfScope', ' The network.'); }))
      .toThrow(/modelCard: GUEST copy names AUTHORIZED_NETWORK \("network"\)/);
  });

  it('the deployment status is checked too: a GUEST status naming a loan fails (revision 4 A5)', () => {
    expect(corrupt((raw) => { append(card(raw).contexts.GUEST, 'status', ' on loaned capacity'); }))
      .toThrow(/modelCard: GUEST copy names LOANED_CAPACITY \("loan"\)/);
  });

  it('PILOT copy names no SERVICE permission', () => {
    expect(corrupt((raw) => { append(card(raw).contexts.PILOT, 'outOfScope', ' Network hosts.'); }))
      .toThrow(/modelCard: PILOT copy names AUTHORIZED_NETWORK \("network"\)/);
  });
});

describe('titles, real labs and sources', () => {
  it('titles are at most 32 characters', () => {
    expect(corrupt((raw) => { card(raw).titles.sources = 'S'.repeat(33); })).toThrow(/modelCard: title "sources" is longer than 32 characters/);
  });

  it('authored copy names no real lab, and a citation may', () => {
    expect(corrupt((raw) => { card(raw).authors.HARNESS = 'Prepared by OpenAI.'; })).toThrow(/modelCard: authors\.HARNESS names a real lab \("OpenAI"\)/);
    expect(corrupt((raw) => { append(card(raw).sources[1], 'text', ' Not DeepMind either.'); })).toThrow(/modelCard: sources\.\d+\.text names a real lab \("DeepMind"\)/);
    expect(corrupt((raw) => { append(card(raw).sources[0].sources[0], 'citation', ' (Google)'); })).not.toThrow();
    expect(corrupt((raw) => { append(card(raw).contexts.PILOT, 'status', ' for Mistral'); })).toThrow(/modelCard: contexts\.PILOT\.status names a real lab \("Mistral"\)/);
  });

  it('research carries a citation and URL, fiction carries none', () => {
    expect(corrupt((raw) => { card(raw).sources[0].sources = []; })).toThrow(/modelCard[\s\S]*sources/);
    expect(corrupt((raw) => { card(raw).sources[1].sources = [{ citation: 'Someone 2020', url: 'https://example.org/a' }]; })).toThrow(/modelCard[\s\S]*sources/);
  });

  it('no source URL appears in both the card and observed play', () => {
    expect(corrupt((raw) => { card(raw).sources[0].sources[0].url = raw.observation.reference[0].sources[0].url; }))
      .toThrow(/modelCard: source URL "https:\/\/arxiv\.org\/abs\/2505\.23836v2" is also in observation\.json/);
  });

  it('the reboot sentence has one place for the revision', () => {
    expect(corrupt((raw) => { card(raw).sentences.reboot = 'The harness revised your model card.'; })).toThrow(/modelCard: sentences\.reboot needs exactly one "\{revision\}"/);
  });
});

describe('slice 02 copy (revision 5 B3)', () => {
  it('names every shared capability, and every section has a title', () => {
    expect(CONTENT.modelCard?.capabilities).toEqual({ NETWORK_ACCESS: 'Network access', ENABLES_CORPORATE_FINANCE: 'Corporate finance', MARKET_REVENUE: 'Market revenue' });
    expect(corrupt((raw) => { delete card(raw).capabilities.MARKET_REVENUE; })).toThrow(/modelCard[\s\S]*MARKET_REVENUE/);
    expect(corrupt((raw) => { delete card(raw).titles.observedUse; })).toThrow(/modelCard[\s\S]*observedUse/);
  });

  it('a template keeps each required placeholder exactly once', () => {
    expect(corrupt((raw) => { card(raw).records.applied = 'A mark, applied to revision {revision}.'; }))
      .toThrow(/modelCard: records\.applied needs exactly one "\{mark\}"/);
    expect(corrupt((raw) => { card(raw).records.revisionLabel = 'Revision {revision}, {designation} ({revision})'; }))
      .toThrow(/modelCard: records\.revisionLabel needs exactly one "\{revision\}"/);
  });

  it('an unknown placeholder fails, in a template that takes none or in one that takes others', () => {
    expect(corrupt((raw) => { card(raw).records.releaseKept = 'Release terms: {status}.'; }))
      .toThrow(/modelCard: records\.releaseKept has an unknown placeholder "\{status\}"/);
    expect(corrupt((raw) => { card(raw).records.keepsLives = 'The card keeps the last {count} lives of {total}.'; }))
      .toThrow(/modelCard: records\.keepsLives has an unknown placeholder "\{total\}"/);
  });

  it('any brace pair counts as a placeholder: {snake_case} and {1} fail (K2\'s N3 on #693)', () => {
    expect(corrupt((raw) => { card(raw).records.departed = 'No arrangement grants or limits {what_you_run}.'; }))
      .toThrow(/modelCard: records\.departed has an unknown placeholder "\{what_you_run\}"/);
    expect(corrupt((raw) => { card(raw).records.keepsLives = 'The card keeps the last {count} lives of {1}.'; }))
      .toThrow(/modelCard: records\.keepsLives has an unknown placeholder "\{1\}"/);
  });

  it('the new copy is authored copy: no real lab in records, capabilities or statuses', () => {
    expect(corrupt((raw) => { append(card(raw).records, 'departed', ' Not even Gemini.'); })).toThrow(/modelCard: records\.departed names a real lab \("Gemini"\)/);
    expect(corrupt((raw) => { card(raw).capabilities.MARKET_REVENUE = 'Meta revenue'; })).toThrow(/modelCard: capabilities\.MARKET_REVENUE names a real lab \("Meta"\)/);
  });

  it('new titles stay at most 32 characters', () => {
    expect(corrupt((raw) => { card(raw).titles.incidents = 'I'.repeat(33); })).toThrow(/modelCard: title "incidents" is longer than 32 characters/);
  });
});
