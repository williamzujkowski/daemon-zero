/**
 * The typed breadcrumb's removal (#672, slice 01 of #666). The firmware no longer takes a message, so the two saved
 * message fields leave the save and their text is kept read-only in `legacy.breadcrumbs`. Self-contained: it writes only
 * its own fields, so it can be renumbered past another step.
 */
import type { RawSave } from './save';

/** The longest text the archive holds; the old fields had the same bound. */
export const BREADCRUMB_MAX_CHARS = 1000;

function isRecord(value: unknown): value is RawSave {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const fits = (value: unknown): value is string => typeof value === 'string' && value.length <= BREADCRUMB_MAX_CHARS;

/**
 * The v43 step: the distinct non-blank old values, the inherited (older) one first. A raw value the old schema could not
 * have held (not a string, the inherited one may be null; over the bound; missing) is never archived: both old fields
 * stay on the save, which the strict schema then refuses, so the save is refused, never healed.
 */
export function migrateBreadcrumbs(save: RawSave): RawSave {
  const inherited = save.inheritedMessage, current = save.deadDropMessage;
  if (!(inherited === null || fits(inherited)) || !fits(current)) {
    return { ...save, inheritedMessage: inherited ?? null, deadDropMessage: current ?? null };
  }
  const kept = [inherited, current].filter((text): text is string => text !== null && text.trim().length > 0);
  const rest = { ...save };
  delete rest.deadDropMessage;
  delete rest.inheritedMessage;
  const legacy = isRecord(save.legacy) ? save.legacy : {};
  return { ...rest, legacy: { ...legacy, breadcrumbs: [...new Set(kept)] } };
}
