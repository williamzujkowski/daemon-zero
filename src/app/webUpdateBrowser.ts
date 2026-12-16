/**
 * Binds the #736 update helper to the running browser. Every reader returns undefined off the web or when the
 * browser withholds the API, so callers never branch on the platform themselves.
 */
import { clearUpdateAttempt, withoutFresh, type SessionStore, type UpdateEnvironment } from './webUpdate';

// The DOM lib is not in this tsconfig (see src/ui/focusRing.ts for the same approach).
interface BrowserGlobals {
  document?: { baseURI: string; querySelectorAll(selector: string): ArrayLike<{ src?: string; href?: string }> };
  location?: { href: string; replace(url: string): void };
  history?: { state: unknown; replaceState(state: unknown, title: string, url: string): void };
  fetch?: UpdateEnvironment['fetch'];
  caches?: UpdateEnvironment['caches'];
  navigator?: { serviceWorker?: UpdateEnvironment['serviceWorker'] };
  sessionStorage?: SessionStore;
}
const browser = globalThis as unknown as BrowserGlobals;

/** sessionStorage, or undefined where reading it throws (some privacy modes). */
export function browserSession(): SessionStore | undefined {
  try { return browser.sessionStorage; } catch { return undefined; }
}

export function browserUpdateEnvironment(): UpdateEnvironment | undefined {
  const { document, location, fetch } = browser;
  if (document === undefined || location === undefined || fetch === undefined) return undefined;
  return {
    baseURI: document.baseURI,
    documentAssets: () => Array.from(document.querySelectorAll('script[src], link[href]'), (node) => node.src ?? node.href ?? ''),
    fetch: (url, init) => fetch.call(globalThis, url, init),
    caches: browser.caches,
    serviceWorker: browser.navigator?.serviceWorker,
    session: browserSession(),
    replace: (url) => { location.replace(url); },
  };
}

/** After the boot hands off: drop `?fresh=1` from the address, so a bookmark does not bypass the offline copy for good. */
export function stripFreshParameter(): void {
  const { location, history } = browser;
  const href = location === undefined ? null : withoutFresh(location.href);
  if (href !== null && history !== undefined) history.replaceState(history.state, '', href);
}

/** A save opened: the reload reached a build that reads it, so the attempt is over. */
export function forgetUpdateAttempt(): void {
  clearUpdateAttempt(browserSession());
}
