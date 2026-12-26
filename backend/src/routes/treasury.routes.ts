import { Router } from 'express';
import {
  createTreasuryAccountSchema,
  createTreasuryMovementSchema,
  treasuryPeriodQuerySchema,
  updateTreasuryAccountSchema,
  updateTreasuryMovementSchema,
} from '@car-rental/shared';
import { authenticate } from '../middleware/authenticate.js';
import { authorizePermission } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/async-handler.js';
import { TreasuryController } from '../controllers/treasury.controller.js';
import {
  treasuryIdParamSchema,
  treasuryLedgerQuerySchema,
  treasuryMovementListQuerySchema,
} from '../validators/treasury.validator.js';

export const treasuryRouter = Router();

treasuryRouter.use('/treasury', authenticate);

// Open to every member: the payment/expense forms list the active accounts
// (names and types only, no balances).
treasuryRouter.get(
  '/treasury/accounts/options',
  asyncHandler(TreasuryController.listAccountOptions),
);

// Everything else is the director's ("treasury.manage").
const directorOnly = authorizePermission('treasury.manage');

treasuryRouter.get(
  '/treasury/summary',
  directorOnly,
  validate({ query: treasuryPeriodQuerySchema }),
  asyncHandler(TreasuryController.getSummary),
);

// Accounts
treasuryRouter.get('/treasury/accounts', directorOnly, asyncHandler(TreasuryController.listAccounts));
treasuryRouter.post(
  '/treasury/accounts',
  directorOnly,
  validate({ body: createTreasuryAccountSchema }),
  asyncHandler(TreasuryController.createAccount),
);
treasuryRouter.patch(
  '/treasury/accounts/:id',
  directorOnly,
  validate({ params: treasuryIdParamSchema, body: updateTreasuryAccountSchema }),
  asyncHandler(TreasuryController.updateAccount),
);
treasuryRouter.post(
  '/treasury/accounts/:id/deactivate',
  directorOnly,
  validate({ params: treasuryIdParamSchema }),
  asyncHandler(TreasuryController.deactivateAccount),
);
treasuryRouter.post(
  '/treasury/accounts/:id/reactivate',
  directorOnly,
  validate({ params: treasuryIdParamSchema }),
  asyncHandler(TreasuryController.reactivateAccount),
);
treasuryRouter.get(
  '/treasury/accounts/:id/ledger',
  directorOnly,
  validate({ params: treasuryIdParamSchema, query: treasuryLedgerQuerySchema }),
  asyncHandler(TreasuryController.getLedger),
);

// Movements
treasuryRouter.get(
  '/treasury/movements',
  directorOnly,
  validate({ query: treasuryMovementListQuerySchema }),
  asyncHandler(TreasuryController.listMovements),
);
treasuryRouter.post(
  '/treasury/movements',
  directorOnly,
  validate({ body: createTreasuryMovementSchema }),
  asyncHandler(TreasuryController.createMovement),
);
treasuryRouter.patch(
  '/treasury/movements/:id',
  directorOnly,
  validate({ params: treasuryIdParamSchema, body: updateTreasuryMovementSchema }),
  asyncHandler(TreasuryController.updateMovement),
);
treasuryRouter.delete(
  '/treasury/movements/:id',
  directorOnly,
  validate({ params: treasuryIdParamSchema }),
  asyncHandler(TreasuryController.archiveMovement),
);
treasuryRouter.post(
  '/treasury/movements/:id/restore',
  directorOnly,
  validate({ params: treasuryIdParamSchema }),
  asyncHandler(TreasuryController.restoreMovement),
);
