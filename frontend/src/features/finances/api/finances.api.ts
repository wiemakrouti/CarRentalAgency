import type {
  CreateExpenseInput,
  CreatePaymentInput,
  ExpenseCategory,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  RevenuePaymentType,
  UpdateExpenseInput,
  UpdatePaymentInput,
} from '@car-rental/shared';
import type { Car } from '@/features/cars/api/cars.api';
import type { Client } from '@/features/clients/api/clients.api';
import { apiClient } from '@/lib/api-client';
import { buildQueryString } from '@/lib/query-string';
import type { PendingApproval } from '@/features/approvals/api/approvals.api';
import type { TreasuryAccountOption } from '@/features/treasury/api/treasury.api';

export type PaymentAttachment = {
  id: string;
  paymentId: string;
  url: string;
  publicId: string;
  createdAt: string;
};

// `rental` is only populated by the Finances payments list/detail endpoints
// (a rental's own nested `payments[]` already sits under that rental, so
// repeating it there would just be duplicate payload — see
// backend/src/repositories/payments.repository.ts).
export type Payment = {
  id: string;
  rentalId: string;
  amount: string;
  method: PaymentMethod;
  type: PaymentType;
  status: PaymentStatus;
  paidAt: string | null;
  notes: string | null;
  deletedAt: string | null;
  createdAt: string;
  attachments: PaymentAttachment[];
  // Where the money landed — null while PENDING (never collected yet).
  accountId: string | null;
  account: TreasuryAccountOption | null;
  rental?: { id: string; rentalNumber: string; car: Car; client: Client };
};

export type Expense = {
  id: string;
  category: ExpenseCategory;
  amount: string;
  carId: string | null;
  car: Car | null;
  description: string;
  date: string;
  receiptUrl: string | null;
  accountId: string;
  account: TreasuryAccountOption;
  deletedAt: string | null;
  createdAt: string;
};

export type FinanceSummary = {
  period: { from: string; to: string };
  // DEPOSIT/DEPOSIT_REFUND excluded — a caution is a refundable hold, not
  // agency income (see deposits below, tracked separately).
  revenue: { total: number; byType: Record<RevenuePaymentType, number> };
  // All-time totals, NOT scoped to `period` — the Cautions card ignores the
  // Résumé date filter (see FinanceSummaryService.getSummary).
  deposits: { collected: number; refunded: number };
  expenses: { total: number; byCategory: Record<ExpenseCategory, number> };
  pendingTotal: number;
  net: number;
};

// One row per rental holding a collected caution, refunded or not — see
// FinanceSummaryService.listDeposits (backend). `refundedAt` is null while
// still outstanding.
export type Deposit = {
  rentalId: string;
  rentalNumber: string;
  car: { brand: string; model: string };
  client: { firstName: string; lastName: string };
  amount: number;
  collectedAt: string | null;
  refundedAt: string | null;
};

export type PaymentListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  rentalId?: string;
  type?: string;
  status?: string;
  method?: string;
  from?: string;
  to?: string;
  includeArchived?: boolean;
};

export type ExpenseListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  category?: string;
  subcategory?: string;
  carId?: string;
  from?: string;
  to?: string;
  includeArchived?: boolean;
};

export type DepositListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: 'OUTSTANDING' | 'REFUNDED';
  from?: string;
  to?: string;
};

export const financesApi = {
  listPayments: (params: PaymentListParams) =>
    apiClient.getPaginated<Payment>(`/finances/payments${buildQueryString(params)}`),
  getPaymentById: (id: string) => apiClient.get<Payment>(`/finances/payments/${id}`),
  createPayment: (input: CreatePaymentInput) => apiClient.post<Payment>('/finances/payments', input),
  updatePayment: (id: string, input: UpdatePaymentInput) =>
    apiClient.patch<Payment>(`/finances/payments/${id}`, input),
  archivePayment: (id: string) => apiClient.delete<Payment>(`/finances/payments/${id}`),
  restorePayment: (id: string) => apiClient.post<Payment>(`/finances/payments/${id}/restore`),
  uploadPaymentAttachment: (paymentId: string, file: File) => {
    const formData = new FormData();
    formData.append('attachment', file);
    return apiClient.postForm<PaymentAttachment>(`/finances/payments/${paymentId}/attachments`, formData);
  },
  deletePaymentAttachment: (paymentId: string, attachmentId: string) =>
    apiClient.delete<{ deleted: boolean }>(`/finances/payments/${paymentId}/attachments/${attachmentId}`),

  listExpenses: (params: ExpenseListParams) =>
    apiClient.getPaginated<Expense>(`/finances/expenses${buildQueryString(params)}`),
  getExpenseById: (id: string) => apiClient.get<Expense>(`/finances/expenses/${id}`),
  // A large expense by an employee comes back as a request (HTTP 202).
  createExpense: (input: CreateExpenseInput) =>
    apiClient.post<Expense | PendingApproval>('/finances/expenses', input),
  updateExpense: (id: string, input: UpdateExpenseInput) =>
    apiClient.patch<Expense | PendingApproval>(`/finances/expenses/${id}`, input),
  archiveExpense: (id: string) => apiClient.delete<Expense>(`/finances/expenses/${id}`),
  restoreExpense: (id: string) => apiClient.post<Expense>(`/finances/expenses/${id}/restore`),

  getSummary: (from: string, to: string) =>
    apiClient.get<FinanceSummary>(`/finances/summary${buildQueryString({ from, to })}`),
  listDeposits: (params: DepositListParams) =>
    apiClient.getPaginated<Deposit>(`/finances/deposits${buildQueryString(params)}`),
};
