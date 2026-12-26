import type { Request, Response } from 'express';
import type {
  CreateTreasuryAccountInput,
  CreateTreasuryMovementInput,
  TreasuryPeriodQuery,
  UpdateTreasuryAccountInput,
  UpdateTreasuryMovementInput,
} from '@car-rental/shared';
import { TreasuryService } from '../services/treasury.service.js';
import type {
  TreasuryLedgerQuery,
  TreasuryMovementListQuery,
} from '../validators/treasury.validator.js';

export const TreasuryController = {
  async listAccountOptions(req: Request, res: Response) {
    const data = await TreasuryService.listAccountOptions(req.user!.agencyId);
    res.status(200).json({ success: true, data });
  },

  async getSummary(req: Request, res: Response) {
    const query = req.query as unknown as TreasuryPeriodQuery;
    const data = await TreasuryService.getSummary(req.user!.agencyId, query);
    res.status(200).json({ success: true, data });
  },

  async listAccounts(req: Request, res: Response) {
    const data = await TreasuryService.listAccounts(req.user!.agencyId);
    res.status(200).json({ success: true, data });
  },

  async createAccount(req: Request, res: Response) {
    const input = req.body as CreateTreasuryAccountInput;
    const data = await TreasuryService.createAccount(req.user!.agencyId, input, req.user!.id, req.ip);
    res.status(201).json({ success: true, data });
  },

  async updateAccount(req: Request, res: Response) {
    const input = req.body as UpdateTreasuryAccountInput;
    const data = await TreasuryService.updateAccount(
      req.user!.agencyId,
      req.params.id!,
      input,
      req.user!.id,
      req.ip,
    );
    res.status(200).json({ success: true, data });
  },

  async deactivateAccount(req: Request, res: Response) {
    const data = await TreasuryService.deactivateAccount(
      req.user!.agencyId,
      req.params.id!,
      req.user!.id,
      req.ip,
    );
    res.status(200).json({ success: true, data });
  },

  async reactivateAccount(req: Request, res: Response) {
    const data = await TreasuryService.reactivateAccount(
      req.user!.agencyId,
      req.params.id!,
      req.user!.id,
      req.ip,
    );
    res.status(200).json({ success: true, data });
  },

  async getLedger(req: Request, res: Response) {
    const query = req.query as unknown as TreasuryLedgerQuery;
    const data = await TreasuryService.getLedger(req.user!.agencyId, req.params.id!, query);
    res.status(200).json({ success: true, data });
  },

  async listMovements(req: Request, res: Response) {
    const query = req.query as unknown as TreasuryMovementListQuery;
    const result = await TreasuryService.listMovements(req.user!.agencyId, query);
    res.status(200).json({
      success: true,
      data: result.items,
      meta: { page: result.page, pageSize: result.pageSize, total: result.total },
    });
  },

  async createMovement(req: Request, res: Response) {
    const input = req.body as CreateTreasuryMovementInput;
    const data = await TreasuryService.createMovement(req.user!.agencyId, input, req.user!.id, req.ip);
    res.status(201).json({ success: true, data });
  },

  async updateMovement(req: Request, res: Response) {
    const input = req.body as UpdateTreasuryMovementInput;
    const data = await TreasuryService.updateMovement(
      req.user!.agencyId,
      req.params.id!,
      input,
      req.user!.id,
      req.ip,
    );
    res.status(200).json({ success: true, data });
  },

  async archiveMovement(req: Request, res: Response) {
    const data = await TreasuryService.archiveMovement(
      req.user!.agencyId,
      req.params.id!,
      req.user!.id,
      req.ip,
    );
    res.status(200).json({ success: true, data });
  },

  async restoreMovement(req: Request, res: Response) {
    const data = await TreasuryService.restoreMovement(
      req.user!.agencyId,
      req.params.id!,
      req.user!.id,
      req.ip,
    );
    res.status(200).json({ success: true, data });
  },
};
