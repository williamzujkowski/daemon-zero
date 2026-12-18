/**
 * The export reader behind the production export spec's package.json backstop (#806): it must hand over every text
 * file, whatever its extension or folder, so a manifest copied into public/ is seen at the export root.
 */
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asText, manifestLeaks, readExport } from './export-files';
import { MANIFEST_MARKERS } from './manifest-strings';

/* eslint-disable security/detect-non-literal-fs-filename -- fixtures under this spec's own mkdtemp directory */

let output = '';

beforeAll(async () => {
  output = await mkdtemp(join(tmpdir(), 'daemon-zero-export-files-'));
  const manifest = await readFile('package.json', 'utf8');
  const files: Record<string, string | Uint8Array> = {
    '_expo/static/js/web/index-0.js': 'console.log("clean")',
    '_expo/static/js/android/index-1.js': 'var a=1;',
    'index.html': `<html><script type="application/json">${manifest}</script></html>`,
    'version.json': manifest,
    'styles/app.css': `/* ${manifest} */`,
    '_expo/static/js/web/index-0.js.map': JSON.stringify({ sourcesContent: [manifest] }),
    'assets/0123abcd': manifest,
    'assets/clean.txt': 'tsx scripts/ is not a command on its own',
    'assets/audio.mp3': new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x7b]),
    // A copy with one stray Latin-1 byte, or a NUL, is "binary" but still carries every ASCII marker (#806 review).
    'pkg-latin1': Buffer.concat([Buffer.from(manifest), Buffer.from([0xe9])]),
    'assets/pkg.svg': Buffer.concat([Buffer.from(manifest), Buffer.from([0x00])]),
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(output, path, '..'), { recursive: true });
    await writeFile(join(output, path), content);
  }
});

afterAll(async () => { await rm(output, { recursive: true, force: true }); });

describe('readExport', () => {
  it('reads every text file whatever its extension or folder, and names the binary ones', async () => {
    const { text, binary } = await readExport(output);
    expect(text.map((file) => file.path).sort()).toEqual([
      '_expo/static/js/android/index-1.js', '_expo/static/js/web/index-0.js', '_expo/static/js/web/index-0.js.map',
      'assets/0123abcd', 'assets/clean.txt', 'index.html', 'styles/app.css', 'version.json',
    ]);
    expect(binary.map((file) => file.path).sort()).toEqual(['assets/audio.mp3', 'assets/pkg.svg', 'pkg-latin1']);
    expect(binary.find((file) => file.path === 'pkg-latin1')?.text.endsWith('}\né')).toBe(true);
    const platforms = Object.fromEntries(text.map((file) => [file.path, file.platform]));
    expect(platforms['_expo/static/js/android/index-1.js']).toBe('android');
    expect(platforms['_expo/static/js/web/index-0.js']).toBe('web');
    expect(platforms['version.json']).toBeUndefined();
  });

  it('reports each file, text or binary, that carries package.json, with every marker in a verbatim copy', async () => {
    const { text, binary } = await readExport(output);
    const leaks = manifestLeaks([...text, ...binary]);
    expect(Object.keys(leaks).sort()).toEqual([
      '_expo/static/js/web/index-0.js.map', 'assets/0123abcd', 'assets/pkg.svg', 'index.html', 'pkg-latin1',
      'styles/app.css', 'version.json',
    ]);
    for (const path of ['version.json', 'pkg-latin1', 'assets/pkg.svg']) expect(leaks[path], path).toBe(MANIFEST_MARKERS.length);
  });
});

describe('asText', () => {
  it('treats a NUL byte or invalid UTF-8 as binary, and UTF-8 text as text', () => {
    expect(asText(new TextEncoder().encode('{"a":"é"}'))).toBe('{"a":"é"}');
    expect(asText(new Uint8Array([0x7b, 0x00, 0x7d]))).toBeUndefined();
    expect(asText(new Uint8Array([0x7b, 0xff, 0x7d]))).toBeUndefined();
    expect(asText(new Uint8Array([]))).toBe('');
  });
});
