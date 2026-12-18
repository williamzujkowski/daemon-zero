/**
 * Reads the `src` of each `<script>` and the `href` of each `<link>` from a published shell, as the HTML tokenizer
 * sees tags (#757). Comments, other markup, text and the contents of raw-text elements (inline scripts, styles) are
 * never read, so a hashed path written there cannot pass for a file the shell loads.
 */

/** The attribute the running document's `script[src]` and `link[href]` are compared on, per tag. */
const WANTED = new Map([['script', 'src'], ['link', 'href']]);
/** Elements whose contents are text up to their own end tag (raw text and RCDATA; noscript as with scripting on). */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript']);
/**
 * Start tags the reader does not model, so they stop it (#762, #827): `plaintext` makes the rest text, `svg` and `math`
 * open foreign content (CDATA, and `style` or `title` that are not raw text), `template` holds content the running
 * document's `querySelectorAll` does not see, and `base` is read below.
 */
const STOP_TAGS = new Set(['plaintext', 'svg', 'math', 'template', 'base']);
/**
 * A `<base>` start tag. The running document resolves every reference against its base, wherever the tag sits, and
 * the reader resolves against the scope, so any read reference could pass for a new build (#827). Past a stop the
 * rest is not modelled, so a match anywhere there counts, even in text: that only makes the shell unreadable.
 */
const BASE_START = /<base[\t\n\f\r />]/gi;
/** An end tag of any raw-text element; the reader takes the first one whose name is the open element's. */
const RAW_END = /<\/(script|style|textarea|title|xmp|iframe|noembed|noframes|noscript)(?=[\t\n\f\r />])/gi;
const LETTER = /^[a-z]$/i;
const TAG_NAME = /[^\t\n\f\r />]*/y;
const BETWEEN_ATTRIBUTES = /[\t\n\f\r /]*/y;
const ATTRIBUTE_NAME = /[^\t\n\f\r />][^\t\n\f\r />=]*/y;
const SPACE = /[\t\n\f\r ]*/y;
const UNQUOTED = /[^\t\n\f\r >]*/y;
const COMMENT_END = /--!?>/g;
/** Characters the HTML rule forbids in an unquoted value: such a value is not read. */
const UNREADABLE = /["'=<`]/;

interface Tag { name: string; attributes: Map<string, string | null>; end: number }

function stickyEnd(pattern: RegExp, html: string, at: number): number {
  pattern.lastIndex = at;
  pattern.exec(html);
  return pattern.lastIndex;
}

/** A value starting at `at`, or null when its quote (or the tag) never closes. */
function readValue(html: string, at: number): { value: string | null; end: number } | null {
  const quote = html.charAt(at);
  if (quote === '"' || quote === "'") {
    const close = html.indexOf(quote, at + 1);
    return close < 0 ? null : { value: html.slice(at + 1, close), end: close + 1 };
  }
  const end = stickyEnd(UNQUOTED, html, at);
  if (end >= html.length) return null;
  const value = html.slice(at, end);
  return { value: UNREADABLE.test(value) ? null : value, end };
}

/**
 * The tag whose name starts at `start`, or null when it never closes: a browser drops a tag still open at the end of
 * the input, and so does this. The first of repeated attributes wins, as in HTML.
 */
function readTag(html: string, start: number): Tag | null {
  let at = stickyEnd(TAG_NAME, html, start);
  const tag: Tag = { name: html.slice(start, at).toLowerCase(), attributes: new Map(), end: 0 };
  for (;;) {
    at = stickyEnd(BETWEEN_ATTRIBUTES, html, at);
    if (at >= html.length) return null;
    if (html.charAt(at) === '>') return { ...tag, end: at + 1 };
    const nameEnd = stickyEnd(ATTRIBUTE_NAME, html, at);
    const name = html.slice(at, nameEnd).toLowerCase();
    at = stickyEnd(SPACE, html, nameEnd);
    let value: string | null = '';
    if (html.charAt(at) === '=') {
      const read = readValue(html, stickyEnd(SPACE, html, at + 1));
      if (read === null) return null;
      ({ value, end: at } = read);
    }
    if (!tag.attributes.has(name)) tag.attributes.set(name, value);
  }
}

/** Past a comment opened just before `at` (`<!-->`, `<!--->`, `-->` or `--!>`), or null when it never closes. */
function afterComment(html: string, at: number): number | null {
  if (html.startsWith('>', at)) return at + 1;
  if (html.startsWith('->', at)) return at + 2;
  // One scan for whichever close comes first: searching for each form apart ran to the end of the page for the
  // form that was not used, once per comment, which made many comments quadratic (#760 review).
  COMMENT_END.lastIndex = at;
  const end = COMMENT_END.exec(html);
  return end === null ? null : end.index + end[0].length;
}

/** Past the next `>` (a doctype, `<?…>` or other bogus comment), or null when there is none. */
function afterBogus(html: string, at: number): number | null {
  const end = html.indexOf('>', at);
  return end < 0 ? null : end + 1;
}

/**
 * The start of a raw-text element's end tag. Null stops reading when it has none, and for a script whose text holds
 * `<!--` before it: HTML's escaped script states can carry that end tag further, and this does not model them.
 */
function rawTextEnd(html: string, at: number, name: string): number | null {
  if (!RAW_TEXT.has(name)) return at;
  RAW_END.lastIndex = at;
  let found = RAW_END.exec(html);
  while (found !== null && found[1]?.toLowerCase() !== name) found = RAW_END.exec(html);
  if (found === null) return null;
  return name === 'script' && html.slice(at, found.index).includes('<!--') ? null : found.index;
}

/** Past the markup that opens at `open`, recording a wanted value; null stops reading. */
function afterMarkup(html: string, open: number, found: string[]): number | null {
  const second = html.charAt(open + 1);
  if (html.startsWith('<!--', open)) return afterComment(html, open + 4);
  if (second === '!' || second === '?') return afterBogus(html, open + 2);
  if (second === '/') {
    if (LETTER.test(html.charAt(open + 2))) return readTag(html, open + 2)?.end ?? null;
    return html.charAt(open + 2) === '>' ? open + 3 : afterBogus(html, open + 2);
  }
  if (!LETTER.test(second)) return open + 1;
  const tag = readTag(html, open + 1);
  if (tag === null || STOP_TAGS.has(tag.name)) return null;
  const wanted = WANTED.get(tag.name);
  const value = wanted === undefined ? undefined : tag.attributes.get(wanted);
  // Character references are not decoded, so a value holding one may name another file than the browser loads. A
  // reference changes only the value, never where the tag ends, so only that value is dropped (#827).
  if (typeof value === 'string' && !value.includes('&')) found.push(value);
  return rawTextEnd(html, tag.end, tag.name);
}

/**
 * The shell's `script[src]` and `link[href]` values in document order, or null when a `<base>` tag makes it
 * unreadable. Anything else it does not model stops the reading, which only ever drops references: fewer references
 * can read as "newest" or "unreachable", never as a new build.
 */
export function shellReferences(html: string): string[] | null {
  const found: string[] = [];
  let at = 0;
  for (;;) {
    const open = html.indexOf('<', at);
    if (open < 0) return found;
    const next = afterMarkup(html, open, found);
    if (next === null) {
      BASE_START.lastIndex = open;
      return BASE_START.test(html) ? null : found;
    }
    at = next;
  }
}
