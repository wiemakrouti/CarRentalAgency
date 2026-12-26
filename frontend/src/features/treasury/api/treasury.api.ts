import type {
  CreateTreasuryAccountInput,
  CreateTreasuryMovementInput,
  ExpenseCategory,
  PaymentMethod,
  PaymentType,
  TreasuryAccountType,
  TreasuryMovementType,
  UpdateTreasuryAccountInput,
  UpdateTreasuryMovementInput,
} from '@car-rental/shared';
import { apiClient } from '@/lib/api-client';
import { buildQueryString } from '@/lib/query-string';

// What the payment/expense forms need — every member of the agency can
// list these (no balances).
export type TreasuryAccountOption = {
  id: string;
  name: string;
  type: TreasuryAccountType;
};

export type TreasuryAccount = TreasuryAccountOption & {
  openingBalance: number;
  openingDate: string;
  openingConfirmedAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  balance: number;
};

export type TreasurySummary = {
  period: { from: string; to: string };
  // The Résumé's "Revenus" for the period, split by the account the money
  // landed in — the parts add up to that exact figure.
  revenue: {
    total: number;
    byAccount: {
      accountId: string | null;
      name: string | null;
      type: TreasuryAccountType | null;
      amount: number;
      // Same amount broken down by payment type (rental, late fee…), largest first.
      byType: { type: PaymentType; amount: number }[];
    }[];
  };
  accounts: TreasuryAccount[];
  totals: { cash: number; bank: number; all: number };
  movements: { transfers: number; ownerWithdrawals: number; ownerContributions: number };
  // True while an active account still has no real opening balance.
  openingPending: boolean;
};

type AccountRef = { id: string; name: string; type: TreasuryAccountType } | null;

export type TreasuryMovement = {
  id: string;
  type: TreasuryMovementType;
  amount: number;
  date: string;
  note: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
  fromAccount: AccountRef;
  toAccount: AccountRef;
  createdBy: { id: string; fullName: string };
  deletedAt: string | null;
  createdAt: string;
};

export type TreasuryLedgerEntry = {
  id: string;
  source: 'PAYMENT' | 'EXPENSE' | 'MOVEMENT';
  date: string;
  // Signed: positive = money in, negative = money out.
  amount: number;
  balanceAfter: number;
  details: {
    paymentType?: PaymentType;
    method?: PaymentMethod;
    rentalId?: string;
    rentalNumber?: string;
    clientName?: string;
    category?: ExpenseCategory;
    description?: string;
    car?: string | null;
    movementType?: TreasuryMovementType;
    counterpartAccount?: string | null;
    note?: string | null;
  };
};

export type TreasuryLedger = {
  account: Omit<TreasuryAccount, 'balance'>;
  period: { from: string; to: string | null };
  startingBalance: number;
  endingBalance: number;
  entries: TreasuryLedgerEntry[];
};

export type TreasuryMovementListParams = {
  page?: number;
  pageSize?: number;
  type?: TreasuryMovementType;
  accountId?: string;
};

export type TreasuryLedgerParams = { from?: string; to?: string };

export const treasuryApi = {
  listAccountOptions: () => apiClient.get<TreasuryAccountOption[]>('/treasury/accounts/options'),
  getSummary: (from: string, to: string) =>
    apiClient.get<TreasurySummary>(`/treasury/summary${buildQueryString({ from, to })}`),
  listAccounts: () => apiClient.get<TreasuryAccount[]>('/treasury/accounts'),
  createAccount: (input: CreateTreasuryAccountInput) =>
    apiClient.post<TreasuryAccount>('/treasury/accounts', input),
  updateAccount: (id: string, input: UpdateTreasuryAccountInput) =>
    apiClient.patch<TreasuryAccount>(`/treasury/accounts/${id}`, input),
  deactivateAccount: (id: string) => apiClient.post<TreasuryAccount>(`/treasury/accounts/${id}/deactivate`),
  reactivateAccount: (id: string) => apiClient.post<TreasuryAccount>(`/treasury/accounts/${id}/reactivate`),
  getLedger: (id: string, params: TreasuryLedgerParams) =>
    apiClient.get<TreasuryLedger>(`/treasury/accounts/${id}/ledger${buildQueryString(params)}`),

  listMovements: (params: TreasuryMovementListParams) =>
    apiClient.getPaginated<TreasuryMovement>(`/treasury/movements${buildQueryString(params)}`),
  createMovement: (input: CreateTreasuryMovementInput) =>
    apiClient.post<TreasuryMovement>('/treasury/movements', input),
  updateMovement: (id: string, input: UpdateTreasuryMovementInput) =>
    apiClient.patch<TreasuryMovement>(`/treasury/movements/${id}`, input),
};
