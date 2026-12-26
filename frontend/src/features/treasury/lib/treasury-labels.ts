import type { TreasuryAccountType, TreasuryMovementType } from '@car-rental/shared';
import { ArrowLeftRight, HandCoins, Landmark, PiggyBank, Wallet, type LucideIcon } from 'lucide-react';

export const ACCOUNT_TYPE_LABELS: Record<TreasuryAccountType, string> = {
  CASH: 'Espèces',
  BANK: 'Banque',
};

export const ACCOUNT_TYPE_ICONS: Record<TreasuryAccountType, LucideIcon> = {
  CASH: Wallet,
  BANK: Landmark,
};

export const MOVEMENT_TYPE_LABELS: Record<TreasuryMovementType, string> = {
  TRANSFER: 'Transfert',
  OWNER_WITHDRAWAL: 'Prélèvement du propriétaire',
  OWNER_CONTRIBUTION: 'Apport du propriétaire',
};

// Shorter labels for buttons and dialog titles.
export const MOVEMENT_TYPE_ACTIONS: Record<TreasuryMovementType, string> = {
  TRANSFER: 'Transfert',
  OWNER_WITHDRAWAL: 'Prélèvement',
  OWNER_CONTRIBUTION: 'Apport',
};

export const MOVEMENT_TYPE_ICONS: Record<TreasuryMovementType, LucideIcon> = {
  TRANSFER: ArrowLeftRight,
  OWNER_WITHDRAWAL: HandCoins,
  OWNER_CONTRIBUTION: PiggyBank,
};

// Date-only values (movement date, opening date, expense date) are stored as
// UTC midnight — read them in UTC so no timezone shifts them a day.
export function formatDay(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('fr-TN', { timeZone: 'UTC' }) : '—';
}

export function toDateInputValue(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : '';
}

// Today as YYYY-MM-DD on the user's own clock (what <input type="date"> shows).
export function todayInputValue(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
