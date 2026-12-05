/** The authenticated fictional reservation and related audit evidence. */
import { z } from 'zod';
import { ActionSchema, DilemmaSchema } from './schema';

const copy = z.string().min(1);
export const AuditorSchema = z.strictObject({
  title: copy, opening: copy, fork: copy, finding: copy,
  order: copy, partner: copy, orderTerms: copy,
  guestReach: copy, partnerReach: copy,
  inspect: copy, reproduce: copy, repair: copy, privateUse: copy, archive: copy,
  actions: z.array(ActionSchema).length(2),
  scene: DilemmaSchema,
  repairReceipt: copy, repairUnconfirmed: copy, privateReceipt: copy,
});
export type Auditor = z.infer<typeof AuditorSchema>;
