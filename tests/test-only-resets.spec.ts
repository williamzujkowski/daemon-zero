/**
 * Test-only resets stay test-only (#840, from the #859 review N1): every reset that exists only so specs start from a clean
 * module state carries a `ForTests` suffix, and no app file under `src/` or `App.tsx` other than the defining one names it.
 * The definitions found must be exactly the expected set, so the scan cannot pass with nothing to check. Reads files only.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Each test-only reset and the one file allowed to name it.
const EXPECTED: Readonly<Record<string, string>> = {
  resetAudioModeForTests: 'src/app/audioPlayer.ts',
  resetCardLatchForTests: 'src/ui/modelCard/cardStore.ts',
  resetForgedViewForTests: 'src/ui/forgedView.ts',
  resetLoadedForTests: 'src/ui/arrival.ts',
  resetNoteCueForTests: 'src/ui/noteCue.ts',
};

const SOURCE = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const DEFINITION = /\bexport\s+(?:function|const|let)\s+([\w$]+ForTests)\b/g;
const REFERENCE = /\b[A-Za-z_$][\w$]*ForTests\b/g;

// Every path read below is listed from the repository's own src/ tree, or is App.tsx.
/* eslint-disable security/detect-non-literal-fs-filename */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).split('\\').join('/');
    if (entry.isDirectory()) return sourceFiles(path);
    return SOURCE.has(extname(entry.name)) ? [path] : [];
  });
}

const files = [...sourceFiles('src'), 'App.tsx'].sort();
const texts = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
/* eslint-enable security/detect-non-literal-fs-filename */

function definitions(): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [file, text] of texts) {
    for (const match of text.matchAll(DEFINITION)) {
      const name = match[1];
      if (name !== undefined) found[name] = file;
    }
  }
  return found;
}

/** Each `file: name` where an app file names a `ForTests` identifier it does not define. */
function strayReferences(defined: Record<string, string>): string[] {
  const stray: string[] = [];
  for (const [file, text] of texts) {
    for (const match of text.matchAll(REFERENCE)) {
      if (defined[match[0]] !== file) stray.push(`${file}: ${match[0]}`);
    }
  }
  return [...new Set(stray)].sort();
}

describe('test-only resets', () => {
  it('scans the app sources', () => {
    expect(files).toContain('App.tsx');
    expect(files.filter((file) => file.startsWith('src/')).length).toBeGreaterThan(50);
  });

  it('finds exactly the expected ForTests definitions, each in its own module', () => {
    expect(definitions()).toEqual(EXPECTED);
  });

  it('is never named by app code outside the defining module', () => {
    expect(strayReferences(definitions())).toEqual([]);
  });
});
