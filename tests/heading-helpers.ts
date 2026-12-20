/**
 * Heading queries for the unit specs. react-native-web 0.22 renders a heading as a native h1-h6 without the
 * redundant role="heading" (its implicit role), keeping aria-level (#809), so these match either form.
 */
import type { Element } from 'happy-dom';

export const HEADING = ':is([role="heading"], h1, h2, h3, h4, h5, h6)';

/** The element's ARIA role, explicit or the implicit heading role of h1-h6; null when it has neither. */
export const roleOf = (element: Element | null | undefined): string | null => {
  if (!element) return null;
  return element.getAttribute('role') ?? (/^H[1-6]$/.test(element.tagName) ? 'heading' : null);
};
