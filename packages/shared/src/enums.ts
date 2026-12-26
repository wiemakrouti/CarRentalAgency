/**
 * Keep every value here in sync with the matching enum in backend/prisma/schema.prisma.
 * Prisma's schema DSL can't import from TS, so this file and the Prisma schema
 * are the two places these values live — this is the intentional source of truth
 * for frontend/shared code; schema.prisma is the source of truth for the DB.
 */

// ADMIN: the agency's director. EMPLOYEE: runs the day-to-day work under
// the director's supervision (see docs/architecture.md § Roles).
export const ROLES = ['ADMIN', 'EMPLOYEE'] as const;
export type Role = (typeof ROLES)[number];

export const CAR_CATEGORIES = ['ECONOMY', 'COMPACT', 'SUV', 'LUXURY', 'VAN'] as const;
export type CarCategory = (typeof CAR_CATEGORIES)[number];

export const TRANSMISSIONS = ['MANUAL', 'AUTOMATIC'] as const;
export type Transmission = (typeof TRANSMISSIONS)[number];

export const FUEL_TYPES = ['GASOLINE', 'DIESEL', 'HYBRID', 'ELECTRIC'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

export const CAR_STATUSES = ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'OUT_OF_SERVICE'] as const;
export type CarStatus = (typeof CAR_STATUSES)[number];

// RENTED is never chosen manually — it's set automatically by the rental
// lifecycle (RentalsService.activate/returnRental via
// CarsRepository.updateStatusGuarded), never through the general car update
// path. Admin-facing status pickers (edit form, quick-change menu, detail
// sheet) only offer these three.
export const MANUALLY_SETTABLE_CAR_STATUSES = [
  'AVAILABLE',
  'MAINTENANCE',
  'OUT_OF_SERVICE',
] as const;

// OUT_OF_SERVICE means the car was sold/retired for good — unlike the other
// two manually-settable statuses, there's no going back from it, so it's a
// valid *target* status (MANUALLY_SETTABLE_CAR_STATUSES above) but never a
// valid *current* status for another manual change (see CarsService.update's
// guard). RENTED is excluded here too, but for the unrelated reason that
// it's never manually settable at all — see MANUALLY_SETTABLE_CAR_STATUSES's
// own comment.
export const CAR_STATUSES_ALLOWING_MANUAL_CHANGE = ['AVAILABLE', 'MAINTENANCE'] as const;

export const CLIENT_DOCUMENT_TYPES = ['ID_CARD', 'DRIVING_LICENSE', 'PASSPORT', 'OTHER'] as const;
export type ClientDocumentType = (typeof CLIENT_DOCUMENT_TYPES)[number];

export const RENTAL_STATUSES = ['RESERVED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'OVERDUE'] as const;
export type RentalStatus = (typeof RENTAL_STATUSES)[number];

export const PAYMENT_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER', 'CHECK'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_TYPES = [
  'RENTAL_PAYMENT',
  'DEPOSIT',
  'DEPOSIT_REFUND',
  'EXTENSION_PAYMENT',
  'LATE_FEE',
  'DAMAGE_FEE',
] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

// Payment types that count as actual agency income — every PAYMENT_TYPES
// value except DEPOSIT/DEPOSIT_REFUND, which settle a refundable hold, not
// revenue (mirrors rental-balance.ts's own identical exclusion on the
// per-rental balance). Shared by FinanceSummaryService (backend) and the
// Finances Résumé tab (frontend) so "Revenus" can never silently start
// counting a caution again in one without the other — collecting then fully
// refunding one would otherwise inflate revenue by 2x its amount.
export const REVENUE_PAYMENT_TYPES = PAYMENT_TYPES.filter(
  (type): type is Exclude<PaymentType, 'DEPOSIT' | 'DEPOSIT_REFUND'> =>
    type !== 'DEPOSIT' && type !== 'DEPOSIT_REFUND',
);
export type RevenuePaymentType = (typeof REVENUE_PAYMENT_TYPES)[number];

export const PAYMENT_STATUSES = ['PENDING', 'COMPLETED', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const EXPENSE_CATEGORIES = ['FUEL', 'INSURANCE', 'REPAIR', 'REGISTRATION', 'OTHER'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

// Treasury (see TreasuryAccount/TreasuryMovement in schema.prisma).
export const TREASURY_ACCOUNT_TYPES = ['CASH', 'BANK'] as const;
export type TreasuryAccountType = (typeof TREASURY_ACCOUNT_TYPES)[number];

export const TREASURY_MOVEMENT_TYPES = ['TRANSFER', 'OWNER_WITHDRAWAL', 'OWNER_CONTRIBUTION'] as const;
export type TreasuryMovementType = (typeof TREASURY_MOVEMENT_TYPES)[number];

// The account type a payment method lands in by default — cash in the cash
// box, everything else (card terminal, transfer, cheque) at the bank. Shared
// so the form's pre-selection and the server's fallback always agree.
export function defaultAccountTypeForMethod(method: PaymentMethod): TreasuryAccountType {
  return method === 'CASH' ? 'CASH' : 'BANK';
}

export const MAINTENANCE_TYPES = [
  'OIL_CHANGE',
  'TIRE_CHANGE',
  'REPAIR',
  'INSPECTION',
  'CLEANING',
  'OTHER',
] as const;
export type MaintenanceType = (typeof MAINTENANCE_TYPES)[number];

/**
 * Free-form but conventionally UPPER_SNAKE_CASE action names written to AuditLog.action.
 * Not a closed Prisma enum (kept as `String` in schema.prisma) so new actions never need a migration —
 * this list exists only to keep naming consistent across services.
 */
export const AUDIT_ACTIONS = [
  'LOGIN',
  'LOGOUT',
  'CREATE',
  'UPDATE',
  'DELETE',
  'RESTORE',
  'CAR_HARD_DELETE',
  'CLIENT_HARD_DELETE',
  'RENTAL_ACTIVATE',
  'RENTAL_RETURN',
  'RENTAL_EXTEND',
  'RENTAL_CANCEL',
  'RENTAL_AUTO_CANCEL',
  // One-off data repair (backend/src/scripts/revert-premature-activations.ts).
  'RENTAL_REVERT_ACTIVATION',
  'CAR_IMAGE_ADD',
  'CAR_IMAGE_REMOVE',
  'CAR_IMAGE_SET_PRIMARY',
  'CLIENT_DOCUMENT_ADD',
  'CLIENT_DOCUMENT_REMOVE',
  'PAYMENT_ATTACHMENT_ADD',
  'PAYMENT_ATTACHMENT_REMOVE',
  'SETTINGS_UPDATE',
  'SETTINGS_LOGO_UPDATE',
  'PROFILE_UPDATE',
  'PASSWORD_CHANGE',
  'PASSWORD_RESET',
  'EMAIL_VERIFY',
  'SESSION_REVOKE',
  'SESSIONS_REVOKE_OTHERS',
  // The director's team management (TeamService).
  'USER_CREATE',
  'USER_UPDATE',
  'USER_DEACTIVATE',
  'USER_REACTIVATE',
  'USER_PASSWORD_RESET',
  // The director's approval of an employee's sensitive action (ApprovalsService).
  'APPROVAL_REQUEST',
  'APPROVAL_APPROVE',
  'APPROVAL_REJECT',
  'APPROVAL_WITHDRAW',
  // The director's treasury management (TreasuryService) — plain
  // CREATE/UPDATE/DELETE/RESTORE cover accounts and movements otherwise.
  'TREASURY_ACCOUNT_DEACTIVATE',
  'TREASURY_ACCOUNT_REACTIVATE',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

// The actions an employee can't do alone — see ApprovalRequest in the
// Prisma schema.
export const APPROVAL_TYPES = ['CAR_PRICE_CHANGE', 'LARGE_EXPENSE', 'LARGE_DISCOUNT'] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
