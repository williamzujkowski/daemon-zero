/**
 * Strings that only package.json carries, for the export backstop (#787): if a bundle holds one, Metro shipped the
 * manifest (#784) however the import was spelled. Each is a key-value pair, so a library naming React or a lone
 * `expo start` in a message does not count; the minifier writes keys unquoted where it can, so both forms match.
 */
import pkg from '../package.json';

export interface ManifestMarker {
  readonly label: string;
  readonly pattern: RegExp;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** `"key":"value"`, `'key':'value'` or, for an identifier key, `key:"value"`, as JSON text or minified JavaScript. */
function pair(key: string, value: string): RegExp {
  const quotedKey = `["'\`]${escape(key)}["'\`]`;
  const keyForm = IDENTIFIER.test(key) ? `(?:${quotedKey}|(?<![\\w$])${escape(key)})` : quotedKey;
  const valueText = escape(JSON.stringify(value).slice(1, -1));
  return new RegExp(`${keyForm}\\s*:\\s*["'\`]${valueText}["'\`]`);
}

const entries = (record: Readonly<Record<string, string>>, kind: string) =>
  Object.entries(record).map(([key, value]): ManifestMarker => ({ label: `${kind} ${key}: ${value}`, pattern: pair(key, value) }));

/** Each distinct `tsx scripts/<file>.ts` command on its own (#801): no library carries this repository's script paths,
 *  and the bare text survives a bundle that spells the manifest as an escaped `JSON.parse("…")` string, where no pair
 *  matches. Takes the scripts as an argument so the spec can count a fixture (#806). */
export const scriptCommands = (scripts: Readonly<Record<string, string>> = pkg.scripts): ManifestMarker[] =>
  [...new Set(Object.values(scripts).flatMap((value) => value.match(/\btsx scripts\/[\w.-]+\.ts\b/g) ?? []))]
    .map((command) => ({ label: `script command ${command}`, pattern: new RegExp(`(?<![\\w.-])${escape(command)}(?![\\w.-])`) }));

/** Every script, every dependency and dev dependency at its pinned version, the packageManager pin, and each script
 *  command that names a file under scripts/. */
export const MANIFEST_MARKERS: readonly ManifestMarker[] = [
  ...entries(pkg.scripts, 'script'),
  ...scriptCommands(),
  ...entries(pkg.dependencies, 'dependency'),
  ...entries(pkg.devDependencies, 'devDependency'),
  { label: `packageManager: ${pkg.packageManager}`, pattern: pair('packageManager', pkg.packageManager) },
  { label: `packageManager value ${pkg.packageManager}`, pattern: new RegExp(escape(pkg.packageManager)) },
];

/** The labels of the markers this text contains; empty when it carries none of the manifest. */
export function manifestStringsIn(text: string): string[] {
  return MANIFEST_MARKERS.filter((marker) => marker.pattern.test(text)).map((marker) => marker.label);
}
