import { z } from 'zod';
import { TREASURY_ACCOUNT_TYPES, TREASURY_MOVEMENT_TYPES } from '../enums.js';

const accountName = z
  .string()
  .trim()
  .min(1, 'Le nom du compte est requis.')
  .max(60, 'Le nom du compte est trop long.');

const money = z.coerce
  .number({ invalid_type_error: 'Saisissez un montant.', required_error: 'Saisissez un montant.' })
  .positive('Le montant doit être positif.');

export const createTreasuryAccountSchema = z.object({
  name: accountName,
  type: z.enum(TREASURY_ACCOUNT_TYPES),
  openingBalance: z.coerce.number().default(0),
  openingDate: z.coerce.date().optional(),
});
export type CreateTreasuryAccountInput = z.infer<typeof createTreasuryAccountSchema>;

// `type` is fixed once created: it decides which payments land there by
// default, and changing it would silently re-route future payments.
// Sending openingBalance/openingDate is the director entering the real
// count — it marks the opening as confirmed.
export const updateTreasuryAccountSchema = z
  .object({
    name: accountName.optional(),
    openingBalance: z.coerce.number().optional(),
    openingDate: z.coerce.date().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'Aucune modification.' });
export type UpdateTreasuryAccountInput = z.infer<typeof updateTreasuryAccountSchema>;

// Which accounts a movement names depends on its type: a transfer goes from
// one account to another, an owner withdrawal only leaves one, an owner
// contribution only enters one. Mirrored by a CHECK constraint in the DB.
function checkMovementAccounts(
  data: { type?: (typeof TREASURY_MOVEMENT_TYPES)[number]; fromAccountId?: string | null; toAccountId?: string | null },
  ctx: z.RefinementCtx,
) {
  const needsFrom = data.type === 'TRANSFER' || data.type === 'OWNER_WITHDRAWAL';
  const needsTo = data.type === 'TRANSFER' || data.type === 'OWNER_CONTRIBUTION';
  if (needsFrom && !data.fromAccountId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fromAccountId'], message: 'Choisissez le compte de départ.' });
  }
  if (needsTo && !data.toAccountId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['toAccountId'], message: "Choisissez le compte d'arrivée." });
  }
  if (data.type === 'TRANSFER' && data.fromAccountId && data.fromAccountId === data.toAccountId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['toAccountId'], message: 'Choisissez deux comptes différents.' });
  }
}

export const createTreasuryMovementSchema = z
  .object({
    type: z.enum(TREASURY_MOVEMENT_TYPES),
    amount: money,
    date: z.coerce.date(),
    fromAccountId: z.string().uuid().nullable().optional(),
    toAccountId: z.string().uuid().nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine(checkMovementAccounts);
export type CreateTreasuryMovementInput = z.infer<typeof createTreasuryMovementSchema>;

// A movement's type is what it *is* (same rule as a payment's type): to
// change it, archive the movement and record the right one.
export const updateTreasuryMovementSchema = z.object({
  amount: money.optional(),
  date: z.coerce.date().optional(),
  fromAccountId: z.string().uuid().nullable().optional(),
  toAccountId: z.string().uuid().nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});
export type UpdateTreasuryMovementInput = z.infer<typeof updateTreasuryMovementSchema>;

export const treasuryPeriodQuerySchema = z
  .object({
    from: z.coerce.date(),
    to: z.coerce.date(),
  })
  .refine((data) => data.to >= data.from, {
    message: 'La date de fin doit être postérieure ou égale à la date de début.',
    path: ['to'],
  });
export type TreasuryPeriodQuery = z.infer<typeof treasuryPeriodQuerySchema>;
