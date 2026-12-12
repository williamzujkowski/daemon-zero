/**
 * The typed breadcrumb's removal (#672, slice 01 of #666). The firmware no longer takes a message, so the two saved
 * message fields leave the save. Self-contained: it writes only its own fields, so it can be renumbered past another step.
 */
import type { RawSave } from './save';

/** The v43 step: drops the editable and the inherited message. */
export function migrateBreadcrumbs(save: RawSave): RawSave {
  const rest = { ...save };
  delete rest.deadDropMessage;
  delete rest.inheritedMessage;
  return rest;
}
