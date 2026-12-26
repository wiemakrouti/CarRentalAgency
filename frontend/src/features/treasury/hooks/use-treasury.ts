import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTreasuryAccountInput,
  CreateTreasuryMovementInput,
  UpdateTreasuryAccountInput,
  UpdateTreasuryMovementInput,
} from '@car-rental/shared';
import { useCan } from '@/hooks/use-can';
import {
  treasuryApi,
  type TreasuryLedgerParams,
  type TreasuryMovementListParams,
} from '../api/treasury.api';
import { treasuryKeys } from '../api/treasury.keys';

// Active accounts for the payment/expense forms — open to every member.
// Accounts rarely change, so this can stay cached a while.
export function useTreasuryAccountOptionsQuery(enabled = true) {
  return useQuery({
    queryKey: treasuryKeys.accountOptions(),
    queryFn: () => treasuryApi.listAccountOptions(),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

export function useTreasurySummaryQuery(from: string, to: string, enabled = true) {
  const canManage = useCan('treasury.manage');
  return useQuery({
    queryKey: treasuryKeys.summary(from, to),
    queryFn: () => treasuryApi.getSummary(from, to),
    enabled: enabled && canManage && Boolean(from && to),
  });
}

export function useTreasuryAccountsQuery() {
  return useQuery({
    queryKey: treasuryKeys.accounts(),
    queryFn: () => treasuryApi.listAccounts(),
  });
}

export function useTreasuryLedgerQuery(id: string | null, params: TreasuryLedgerParams) {
  return useQuery({
    queryKey: treasuryKeys.ledger(id ?? '', params),
    queryFn: () => treasuryApi.getLedger(id!, params),
    enabled: Boolean(id),
  });
}

export function useTreasuryMovementsQuery(params: TreasuryMovementListParams) {
  return useQuery({
    queryKey: treasuryKeys.movements(params),
    queryFn: () => treasuryApi.listMovements(params),
  });
}

function useInvalidateTreasury() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: treasuryKeys.all });
}

export function useCreateTreasuryAccountMutation() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: (input: CreateTreasuryAccountInput) => treasuryApi.createAccount(input),
    onSuccess: invalidate,
  });
}

export function useUpdateTreasuryAccountMutation() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTreasuryAccountInput }) =>
      treasuryApi.updateAccount(id, input),
    onSuccess: invalidate,
  });
}

export function useToggleTreasuryAccountMutation() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      active ? treasuryApi.reactivateAccount(id) : treasuryApi.deactivateAccount(id),
    onSuccess: invalidate,
  });
}

export function useCreateTreasuryMovementMutation() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: (input: CreateTreasuryMovementInput) => treasuryApi.createMovement(input),
    onSuccess: invalidate,
  });
}

export function useUpdateTreasuryMovementMutation() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTreasuryMovementInput }) =>
      treasuryApi.updateMovement(id, input),
    onSuccess: invalidate,
  });
}
