/**
 * Corrupting the shipped content to prove a rule names its own mistake (model card spec revision 5, A1): shared by the
 * content spec, which expects each corruption to throw, and the reveal spec, which builds a registry that still loads.
 */
import { buildRegistry, RAW_CONTENT, type RawContent } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';

export type Json = Record<string, any>;

/** A builder for the shipped content with `change` applied: call it to see whether integrity accepts the result. */
export function corrupt(change: (raw: Json) => void): () => ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json; change(raw);
  return () => buildRegistry(raw as RawContent);
}

export const card = (raw: Json): Json => raw.modelCard;
export const node = (raw: Json, id: string): Json => raw.phases.flatMap((phase: Json) => phase.nodes).find((n: Json) => n.id === id);
/** Adds `text` to the string at `record[key]`. */
export const append = (record: any, key: string, text: string) => { record[key] = String(record[key]) + text; };
export const echoesOn = (raw: Json, id: string): Json[] => raw.echoes.echoes.filter((e: Json) => e.onNode === id);
