/**
 * "[ UPDATE ]" (reload to the latest build) for a save from a newer build (#736, spec revision 5 D1-D3). The helper probes the network
 * shell and compares its content-hashed files with the running document's. Only when the network has a different
 * build does it clear this scope's offline copy and reload past the worker. The browser objects are passed in.
 */
import type { HeldVersion } from './storage';

/**
 * Session-only marker that a reload for this save version already happened. It holds the version's kind and number
 * (`game:46`, `envelope:3`), never a save, so an envelope version and a game schema version cannot be confused (#747).
 */
export const UPDATE_ATTEMPT_KEY = 'daemon-zero.update-attempt';
/** The marker the offline bootstrap (scripts/prepare-web-offline.ts) puts in every published shell. */
const BOOTSTRAP_MARKER = '<script data-daemon-offline>';
/** The content-hash rule prepare-web-offline.ts enforces on every exported script and style. */
const HASHED_FILE = /-[\da-f]{16,}\.(?:css|js)$/;
/**
 * A `src` or `href` value: double-quoted, single-quoted or unquoted (the HTML rule: no whitespace, quotes, `=`, `<`,
 * `>` or backtick), with optional space around `=` (#747). A value it cannot read is skipped, which fails safe: no
 * hashed file reads as unreachable, and nothing is cleared.
 */
const REFERENCE = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

export interface ProbedShell {
  ok: boolean;
  redirected: boolean;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export interface SessionStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface UpdateEnvironment {
  baseURI: string;
  /** The running document's `script[src]` and `link[href]` values. */
  documentAssets(): readonly string[];
  fetch(url: string, init: { cache: 'reload'; redirect: 'error' }): Promise<ProbedShell>;
  caches: { keys(): Promise<string[]>; delete(name: string): Promise<boolean> } | undefined;
  serviceWorker: { getRegistrations(): Promise<readonly { scope: string; unregister(): Promise<boolean> }[]> } | undefined;
  session: SessionStore | undefined;
  replace(url: string): void;
}

export type UpdateOutcome = 'unreachable' | 'newest' | 'reloading';

/** The default scope of `register('./service-worker.js')`: the document's directory. */
export function scopeOf(baseURI: string): string {
  return new URL('./', baseURI).href;
}

/** Hashed `_expo/static/` files a document names, resolved to absolute URLs so relative and absolute forms agree. */
function hashedFiles(references: Iterable<string>, scope: string): Set<string> {
  const root = new URL(scope);
  const files = new Set<string>();
  for (const reference of references) {
    let url: URL;
    try { url = new URL(reference, scope); } catch { continue; }
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname + '_expo/static/')) continue;
    if (HASHED_FILE.test(url.pathname)) files.add(url.origin + url.pathname);
  }
  return files;
}

/** The network shell's hashed files, or null when the response is not this game's published shell. */
async function probe(env: UpdateEnvironment, scope: string): Promise<Set<string> | null> {
  try {
    const response = await env.fetch(new URL('./?fresh=1', scope).href, { cache: 'reload', redirect: 'error' });
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    if (!response.ok || response.redirected || !type.startsWith('text/html')) return null;
    const body = await response.text();
    if (!body.includes(BOOTSTRAP_MARKER)) return null;
    const files = hashedFiles(Array.from(body.matchAll(REFERENCE), (match) => match[1] ?? match[2] ?? match[3] ?? ''), scope);
    return files.size > 0 ? files : null;
  } catch {
    return null;
  }
}

/** Unregisters only the worker at exactly this scope and deletes only its release caches; failures are ignored. */
async function clearOfflineCopy(env: UpdateEnvironment, scope: string): Promise<void> {
  try {
    const registrations = await env.serviceWorker?.getRegistrations() ?? [];
    await Promise.all(registrations.filter((entry) => entry.scope === scope).map((entry) => entry.unregister().catch(() => false)));
  } catch { /* ?fresh=1 alone bypasses the worker. */ }
  const prefix = 'daemon-zero-offline:' + encodeURIComponent(scope) + ':';
  const caches = env.caches;
  if (caches === undefined) return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix)).map((key) => caches.delete(key).catch(() => false)));
  } catch { /* A stale cache is replaced by the next worker install. */ }
}

/** The flag's value for a held save: its kind of version and the number. */
function attemptTag(held: HeldVersion): string {
  return held.versionKind + ':' + String(held.saveVersion);
}

export async function reloadToUpdate(env: UpdateEnvironment, held: HeldVersion): Promise<UpdateOutcome> {
  const scope = scopeOf(env.baseURI);
  const network = await probe(env, scope);
  // Clearing while offline would leave no copy to start from, so an unusable answer changes nothing.
  if (network === null) return 'unreachable';
  // Only the running document decides: a stale tab may see two release caches, and either could be the wrong one.
  const running = hashedFiles(env.documentAssets(), scope);
  if ([...network].every((file) => running.has(file))) return 'newest';
  await clearOfflineCopy(env, scope);
  try { env.session?.setItem(UPDATE_ATTEMPT_KEY, attemptTag(held)); } catch { /* Only the status wording depends on it. */ }
  env.replace(new URL('./?fresh=1', scope).href);
  return 'reloading';
}

/**
 * True after a reload for this same kind and number of save version: the latest build still cannot open it. The
 * flag is untrusted, so only an exact match counts; anything else, such as a bare number left by an earlier build,
 * reads as no attempt and changes only the status wording.
 */
export function attemptedUpdate(session: SessionStore | undefined, held: HeldVersion): boolean {
  try { return session?.getItem(UPDATE_ATTEMPT_KEY) === attemptTag(held); } catch { return false; }
}

export function clearUpdateAttempt(session: SessionStore | undefined): void {
  try { session?.removeItem(UPDATE_ATTEMPT_KEY); } catch { /* Nothing to clear. */ }
}

/** The URL without `fresh`, so a bookmark does not bypass the offline copy for good; null when there is none. */
export function withoutFresh(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has('fresh')) return null;
  url.searchParams.delete('fresh');
  return url.href;
}
