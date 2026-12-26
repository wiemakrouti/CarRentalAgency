# Database

PostgreSQL via Prisma. Schema: `backend/prisma/schema.prisma` (source of truth for the DB — keep this doc in sync when it changes, don't let them drift). Enum values also live in `packages/shared/src/enums.ts` for frontend/shared use — the two must match by hand (Prisma's schema DSL can't import TS).

Money fields use `Decimal(10,3)` — TND (Tunisian Dinar) has 3 decimal places (millimes).

## Entities

| Model | Purpose |
|---|---|
| `User` | Single admin today; `role` field ready for future multi-user |
| `Car` | Fleet vehicle; `CarImage` (1–N) for photos |
| `Client` | Renter; `ClientDocument` (1–N) for ID/license scans |
| `Rental` | Core entity — the "Locations" module. Owns pickup/return dates, snapshotted `dailyRate`/`totalAmount`, deposit, status lifecycle |
| `RentalExtension` | Audit trail of "extend rental" (1–N from `Rental`) |
| `Payment` | Ledger entry per rental (deposit, balance, late fee, damage fee, refund); `PaymentAttachment` (1–N) for damage photos; `accountId` = the treasury account the money landed in (null while `PENDING`) |
| `Expense` | Agency-wide or car-specific cost, `carId` nullable; `accountId` = the treasury account it was paid from |
| `TreasuryAccount` | Where money physically is — a cash box (`CASH`) or a bank account (`BANK`). `openingBalance`/`openingDate` (the director's real count), `openingConfirmedAt` (null until entered), `deactivatedAt`. Balance is computed, never stored — see `docs/business-rules.md` § Trésorerie |
| `TreasuryMovement` | Internal money movement, neither revenue nor expense: `TRANSFER` (from → to), `OWNER_WITHDRAWAL` (from), `OWNER_CONTRIBUTION` (to). Soft-deletable |
| `MaintenanceRecord` | Per-car service history + `nextDueDate`/`nextDueMileage` |
| `Setting` | Singleton row: agency profile, currency, contract languages, deposit default, tax rate |
| `AuditLog` | Who did what, when, before/after — see `docs/architecture.md` |
| `RefreshToken` | One row per login session/device — see "Authentication" below |

## Soft delete

`deletedAt DateTime?` on Rental, Payment, Expense, MaintenanceRecord, TreasuryMovement — see `docs/architecture.md` § Soft delete. **Car and Client are the exceptions**: neither has a `deletedAt` column; both are guarded hard-deletes instead (`CarsRepository`/`ClientsRepository.countRelations`), so `Car.licensePlate`, `Car.vin`, `Client.email` are plain unique constraints, not the partial "unique among non-archived rows" indexes they used to be before each model's own soft-delete-removal migration (`remove_car_soft_delete`, `remove_client_soft_delete`).

## Authentication

`RefreshToken` is stateful by design (not a self-contained JWT): the access token is a short-lived JWT (15m, `JWT_ACCESS_SECRET`), verified by signature only; the refresh token is a random opaque value, hashed (SHA-256, not bcrypt — the token is already high-entropy so a slow KDF buys nothing) and stored as `RefreshToken.tokenHash`. One row per session/device — logging in on a second device doesn't touch the first device's row.

- **Login** creates a new row.
- **Refresh rotates**: the presented row is marked `revokedAt` and linked to its replacement via `replacedByTokenId`; a *new* row is created and its raw token sent back in the cookie. The old row's raw value is worthless afterward (only its hash was ever stored, and it's now flagged revoked).
- **Reuse of a revoked token is treated as theft** — the refresh endpoint responds by revoking every other active row for that user, forcing all sessions to re-login.
- **Logout** deletes the current row outright (a session record, not a business entity — the soft-delete policy below doesn't apply to it).
- **Cleanup**: expired/revoked rows are not deleted on read; a future scheduled job prunes them (`RefreshTokenRepository` exposes the query already, see `backend/src/repositories/refresh-token.repository.ts`).

## Key design decisions

- **`Rental.dailyRate`/`totalAmount` are snapshotted**, not read live from `Car.dailyRate` — a later price change never retroactively alters a historical contract.
- **`Rental.catalogDailyRate`** records `Car.dailyRate` at creation. It differs from `Rental.dailyRate` when the admin negotiated a price for that rental only; existing rows were backfilled with `catalogDailyRate = dailyRate`.
- **`RentalStatus.OVERDUE`** is not flipped by a background job (no scheduler in v1). It's set by the return flow when a rental comes back late; read-side queries (dashboard) treat `ACTIVE` + past `plannedReturnDate` as overdue for display/counting.
- **`Payment` is normalized under `Rental`**, not a flat `amountPaid` field — a rental can have multiple payment events with different methods and types.
- **`Expense.carId` is nullable** — not every agency expense is car-specific.
- **Treasury balances are computed, not stored** — a stored running balance would drift the first time a past payment is corrected or archived. `TreasuryRepository.sumFlows` aggregates per account since its `openingDate`; a payment's date is `paidAt` (falling back to `createdAt`), compared from the start of the opening day in Tunis time.
- **`treasury_movements_accounts_check`** (hand-written `CHECK` in the `add_treasury` migration) enforces which of `fromAccountId`/`toAccountId` a movement sets for its type. Treasury FKs are `ON DELETE RESTRICT` — accounts are deactivated, never deleted.

## Indexes

- Unique: `User.email`, `Rental.rentalNumber`, `ContractDocument.rentalId`, `Car.licensePlate`, `Car.vin`, `Client.email`.
- `Rental.status`, `Rental(carId, pickupDate, plannedReturnDate)` — the composite index that makes the availability-overlap check fast.
- `Payment.accountId`, `Expense.accountId`, `TreasuryMovement(agencyId, date)`, `TreasuryMovement.fromAccountId`/`toAccountId`; unique `TreasuryAccount(agencyId, name)`.
- `Car.status`, `Client.phone`, `Payment.type`, `Expense.date`, `MaintenanceRecord.carId`, `AuditLog(entityType, entityId)`, `AuditLog(userId, createdAt)`.
- `deletedAt` indexed on every soft-deletable model (list queries filter on it constantly) — not on Car/Client, which don't have the column.

## Migrations

`npm run prisma:migrate --workspace backend` (dev) / `prisma migrate deploy` (prod, run via Docker entrypoint or manually before `backend` starts). Seed: `npm run seed --workspace backend` (see `backend/prisma/seed.ts`).
