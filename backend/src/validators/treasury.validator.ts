import { z } from 'zod';
import {
  TREASURY_MOVEMENT_TYPES,
  includeArchivedQuerySchema,
  paginationQuerySchema,
} from '@car-rental/shared';

export const treasuryIdParamSchema = z.object({ id: z.string().uuid() });

export const treasuryMovementListQuerySchema = paginationQuerySchema
  .merge(includeArchivedQuerySchema)
  .extend({
    type: z.enum(TREASURY_MOVEMENT_TYPES).optional(),
    accountId: z.string().uuid().optional(),
  });
export type TreasuryMovementListQuery = z.infer<typeof treasuryMovementListQuerySchema>;

// Optional window on an account statement — the whole history since the
// account's opening date when omitted.
export const treasuryLedgerQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: 'La date de fin doit être postérieure ou égale à la date de début.',
    path: ['to'],
  });
export type TreasuryLedgerQuery = z.infer<typeof treasuryLedgerQuerySchema>;
