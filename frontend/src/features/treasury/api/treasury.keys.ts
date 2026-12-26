import type { TreasuryLedgerParams, TreasuryMovementListParams } from './treasury.api';

// Everything under one root: any payment, expense or movement can change
// every balance, so invalidating `treasuryKeys.all` is the safe default.
export const treasuryKeys = {
  all: ['treasury'] as const,
  accountOptions: () => [...treasuryKeys.all, 'account-options'] as const,
  accounts: () => [...treasuryKeys.all, 'accounts'] as const,
  summary: (from: string, to: string) => [...treasuryKeys.all, 'summary', from, to] as const,
  ledger: (id: string, params: TreasuryLedgerParams) => [...treasuryKeys.all, 'ledger', id, params] as const,
  movements: (params: TreasuryMovementListParams) => [...treasuryKeys.all, 'movements', params] as const,
};
