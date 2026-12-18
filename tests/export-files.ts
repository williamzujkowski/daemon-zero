/**
 * Reads every file an `expo export` emitted, for the production export spec: the text ones whatever their extension
 * (JavaScript chunks, index.html, metadata.json, the web manifest and anything copied from public/), and the names of
 * the binary ones. A package.json copied into public/ ships as plain JSON at the export root, not in a chunk (#806).
 */
import { openAsBlob } from 'node:fs';
import { opendir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { manifestStringsIn } from './manifest-strings';

export const EXPORT_PLATFORMS = ['web', 'android', 'ios'] as const;

export interface ExportFile {
  /** Relative to the export folder, with `/` separators. */
  readonly path: string;
  /** The platform folder the file sits under, if any; files at the export root (public/ copies) have none. */
  readonly platform: string | undefined;
  readonly text: string;
}

export interface ExportContents {
  readonly text: readonly ExportFile[];
  readonly binary: readonly string[];
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/** The file as text, or undefined when it is binary: not valid UTF-8, or holding a NUL byte (images, audio, fonts). */
export function asText(bytes: Uint8Array): string | undefined {
  if (bytes.includes(0)) return undefined;
  try {
    return UTF8.decode(bytes);
  } catch {
    return undefined;
  }
}

const platformOf = (path: string) => EXPORT_PLATFORMS.find((platform) => path.split('/').slice(0, -1).includes(platform));

/** Every file under the export folder, split into text files (with their content) and binary file paths. */
export async function readExport(output: string): Promise<ExportContents> {
  const text: ExportFile[] = [];
  const binary: string[] = [];
  for await (const entry of await opendir(output, { recursive: true })) {
    if (!entry.isFile()) continue;
    const path = relative(output, join(entry.parentPath, entry.name)).split(sep).join('/');
    const content = asText(new Uint8Array(await (await openAsBlob(join(entry.parentPath, entry.name))).arrayBuffer()));
    if (content === undefined) binary.push(path);
    else text.push({ path, platform: platformOf(path), text: content });
  }
  return { text, binary };
}

/** The text files that carry package.json, each with how many distinct manifest markers it holds; empty when clean. */
export function manifestLeaks(files: readonly ExportFile[]): Record<string, number> {
  return Object.fromEntries(files.map((file) => [file.path, manifestStringsIn(file.text).length] as const)
    .filter(([, count]) => count > 0));
}
