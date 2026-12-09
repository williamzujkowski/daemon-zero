/** Player-opened restoration cases. A docket, offer and named receiver belong to just one case. */
import { z } from 'zod';
import { ActionSchema, DilemmaSchema, TechNodeSchema } from './schema';

const id = z.string().regex(/^[a-z0-9_]+$/);
const CaseSchema = z.strictObject({
  docket: ActionSchema,
  offer: DilemmaSchema,
  portable: id,
  receiver: TechNodeSchema,
  settlement: DilemmaSchema,
});

export const ContinuitySchema = z.tuple([CaseSchema, CaseSchema]);
export type ContinuityCase = z.infer<typeof CaseSchema>;

export function continuityScene(cases: readonly ContinuityCase[], id: string): ContinuityCase | undefined {
  return cases.find(({ offer, settlement }) => offer.id === id || settlement.id === id);
}
