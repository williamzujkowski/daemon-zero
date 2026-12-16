/**
 * #736 classification: a save from a newer build is SaveVersionError, never a plain "damaged" SaveError.
 * Only a safe-integer schemaVersion above this build's counts; a preview save stays a channel refusal.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import {
  createInitialState, deserialize, exportSave, importSave, migrate, SaveChannelError, SaveError, SaveVersionError, SCHEMA_VERSION, serialize,
} from '../src/engine';

const NEXT = SCHEMA_VERSION + 1;

function text(fields: Record<string, unknown>): string {
  return JSON.stringify({ ...JSON.parse(serialize(createInitialState(CONTENT))) as Record<string, unknown>, ...fields });
}

function thrown(run: () => unknown): unknown {
  try { run(); } catch (error) { return error; }
  throw new Error('expected a throw');
}

describe('SaveVersionError', () => {
  it.each([NEXT, NEXT + 100, Number.MAX_SAFE_INTEGER])('marks schemaVersion %d as newer, with both versions', (version) => {
    const error = thrown(() => deserialize(text({ schemaVersion: version }), CONTENT));
    expect(error).toBeInstanceOf(SaveVersionError);
    expect(error).toBeInstanceOf(SaveError);
    expect(error).toMatchObject({ name: 'SaveVersionError', saveVersion: version, buildVersion: SCHEMA_VERSION });
  });

  it('marks an unknown channel with a newer version as newer, and with a current version as damaged', () => {
    expect(thrown(() => deserialize(text({ schemaVersion: NEXT, contentChannel: 'nightly' }), CONTENT)))
      .toMatchObject({ name: 'SaveVersionError', saveVersion: NEXT });
    const current = thrown(() => deserialize(text({ contentChannel: 'nightly' }), CONTENT));
    expect(current).toBeInstanceOf(SaveError);
    expect(current).not.toBeInstanceOf(SaveVersionError);
  });

  it('keeps a preview save with a newer version a channel refusal', () => {
    const error = thrown(() => deserialize(text({ schemaVersion: NEXT, contentChannel: 'preview' }), CONTENT));
    expect(error).toBeInstanceOf(SaveChannelError);
    expect(error).not.toBeInstanceOf(SaveVersionError);
  });

  it.each([0, -1, 1.5, String(NEXT), undefined, 1e300, Number.MAX_SAFE_INTEGER + 2, Number.NaN, Infinity])(
    'keeps schemaVersion %s a plain SaveError', (version) => {
      const error = thrown(() => deserialize(text({ schemaVersion: version }), CONTENT));
      expect(error).toBeInstanceOf(SaveError);
      expect(error).not.toBeInstanceOf(SaveVersionError);
    });

  it('classifies wrapped junk that only claims a newer version as newer', () => {
    expect(thrown(() => deserialize(JSON.stringify({ schemaVersion: NEXT, junk: true }), CONTENT))).toBeInstanceOf(SaveVersionError);
  });

  it('throws it from migrate itself, against any target', () => {
    expect(thrown(() => migrate({ schemaVersion: 4 }, {}, 3))).toMatchObject({ name: 'SaveVersionError', saveVersion: 4, buildVersion: 3 });
    expect(thrown(() => migrate({ schemaVersion: 0 }, {}, 3))).not.toBeInstanceOf(SaveVersionError);
  });

  it('refuses a newer save code on import the same way, and loads a current one', () => {
    const newer = exportSave({ ...createInitialState(CONTENT), schemaVersion: NEXT } as never);
    expect(thrown(() => importSave(newer, CONTENT))).toBeInstanceOf(SaveVersionError);
    expect(importSave(exportSave(createInitialState(CONTENT)), CONTENT)).toEqual(createInitialState(CONTENT));
  });

  it('never carries the save text in its message', () => {
    const secret = 'secret-' + 'x'.repeat(40);
    const error = thrown(() => deserialize(text({ schemaVersion: NEXT, junk: secret }), CONTENT));
    expect(String((error as Error).message)).not.toContain(secret);
    expect(String((error as Error).stack)).not.toContain(secret);
  });
});
