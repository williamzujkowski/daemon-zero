/**
 * The model card's lint guard (#678, spec revision 3 §7): code under src/engine/modelCard*.ts and src/ui/modelCard/
 * cannot casually reach the evaluator's weight or the planted-find machinery, and the override that says so still
 * carries the engine-wide and UI-wide bans it had to restate (flat config replaces a rule's options per file). This
 * stops casual reach only; the invariance tests in tests/ui-model-card-invariance.spec.ts are the leak guard.
 */
import { describe, expect, it } from 'vitest';
import { ruleLinter } from './lint-helpers';

const ENGINE = 'src/engine/modelCard.ts', UI = 'src/ui/modelCard/ModelCardPage.tsx';

async function fires(ruleId: string, filePath: string, code: string): Promise<boolean> {
  const messages = await ruleLinter(ruleId).messages(filePath, code);
  // Only the rule under test runs, so anything else (a parse error, an ignored file) is a broken check.
  expect(messages.every((message) => message.ruleId === ruleId), filePath + ': ' + JSON.stringify(messages)).toBe(true);
  return messages.length > 0;
}

describe('imports the card may not make', () => {
  const RULE = 'no-restricted-imports';
  it('bans the weight and deal modules from the card\'s engine file', async () => {
    expect(await fires(RULE, ENGINE, "import { evaluatorWeight } from './evaluatorWeight';")).toBe(true);
    expect(await fires(RULE, ENGINE, "import * as deal from './observationDeal';")).toBe(true);
  });

  it('bans each named export from the barrel and from any module, in engine and UI', async () => {
    for (const name of ['evaluatorWeight', 'windowIterations', 'checked', 'dealPlanted', 'isPlanted', 'choicePayload', 'recordTake']) {
      expect(await fires(RULE, ENGINE, `import { ${name} } from './index';`), name).toBe(true);
      expect(await fires(RULE, ENGINE, `import { ${name} } from './observation';`), name).toBe(true);
      expect(await fires(RULE, UI, `import { ${name} } from '../../engine';`), name).toBe(true);
    }
  });

  it('still bans UI frameworks from the card\'s engine file, and allows what the card needs', async () => {
    expect(await fires(RULE, ENGINE, "import { View } from 'react-native';")).toBe(true);
    expect(await fires(RULE, ENGINE, "import { observationReading } from './observationReading';")).toBe(false);
    expect(await fires(RULE, UI, "import { modelCardView } from '../../engine';")).toBe(false);
  });

  it('leaves the rest of the engine as it was', async () => {
    expect(await fires(RULE, 'src/engine/observation.ts', "import { dealPlanted } from './observationDeal';")).toBe(false);
    expect(await fires(RULE, 'src/engine/observation.ts', "import { View } from 'react-native';")).toBe(true);
  }, 30_000);
}, 60_000);

describe('reads the card may not make', () => {
  const RULE = 'no-restricted-syntax';
  it('bans member reads of the deal, the salt, the tell counters, against-interest and the weight', async () => {
    for (const code of ['s.observation.deals', 's.campaign.observation.salt', 'tell.armed', 'tell.dodges', 'answer.againstInterest', 'reg.exchanges.weight', "tell['dodges']"]) {
      expect(await fires(RULE, ENGINE, `export const sample = (s: any, reg: any, tell: any, answer: any) => ${code};`), code).toBe(true);
      expect(await fires(RULE, UI, `export const sample = (s: any, reg: any, tell: any, answer: any) => ${code};`), code).toBe(true);
    }
    expect(await fires(RULE, ENGINE, 'export const sample = (view: any) => view.dispositions.reading;')).toBe(false);
  });

  it('still bans content ids in the card\'s engine file and content and widget ids in its UI', async () => {
    expect(await fires(RULE, ENGINE, "export const sample = 'p0_run_table';")).toBe(true);
    expect(await fires(RULE, UI, "export const sample = 'p0_run_table';")).toBe(true);
    expect(await fires(RULE, UI, "export const sample = 'RUN_TABLE';")).toBe(true);
  });

  it('leaves the rest of the UI as it was', async () => {
    expect(await fires(RULE, 'src/ui/ObservedPlay.tsx', 'export const sample = (tell: any) => tell.dodges;')).toBe(false);
  });
}, 60_000);
