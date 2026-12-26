-- CreateEnum
CREATE TYPE "TreasuryAccountType" AS ENUM ('CASH', 'BANK');

-- CreateEnum
CREATE TYPE "TreasuryMovementType" AS ENUM ('TRANSFER', 'OWNER_WITHDRAWAL', 'OWNER_CONTRIBUTION');

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "accountId" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "accountId" TEXT;

-- CreateTable
CREATE TABLE "treasury_accounts" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "TreasuryAccountType" NOT NULL,
    "openingBalance" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "openingDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openingConfirmedAt" TIMESTAMP(3),
    "deactivatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "treasury_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treasury_movements" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "type" "TreasuryMovementType" NOT NULL,
    "amount" DECIMAL(10,3) NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "fromAccountId" TEXT,
    "toAccountId" TEXT,
    "createdById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "treasury_movements_pkey" PRIMARY KEY ("id")
);

-- Backfill (hand-written): every existing agency gets the two default
-- accounts, and existing history is attached to them — cash payments to the
-- cash box, every other method to the bank, every expense to the cash box.
-- PENDING payments stay unattached until settled. Opening balances start at
-- 0 (openingConfirmedAt NULL) so the director is prompted for the real ones.
-- openingDate is today's calendar day in Tunis, in the app's date-only
-- representation (UTC midnight) — see agencyDay() in date-utils.ts.
INSERT INTO "treasury_accounts" ("id", "agencyId", "name", "type", "openingDate", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'Caisse', 'CASH', date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Tunis'), CURRENT_TIMESTAMP FROM "agencies";
INSERT INTO "treasury_accounts" ("id", "agencyId", "name", "type", "openingDate", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'Banque', 'BANK', date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Tunis'), CURRENT_TIMESTAMP FROM "agencies";

UPDATE "payments" p SET "accountId" = a."id"
FROM "treasury_accounts" a
WHERE a."agencyId" = p."agencyId"
  AND p."status" <> 'PENDING'
  AND a."type" = (CASE WHEN p."method" = 'CASH' THEN 'CASH' ELSE 'BANK' END)::"TreasuryAccountType";

UPDATE "expenses" e SET "accountId" = a."id"
FROM "treasury_accounts" a
WHERE a."agencyId" = e."agencyId" AND a."type" = 'CASH';

ALTER TABLE "expenses" ALTER COLUMN "accountId" SET NOT NULL;

-- Hand-written guard: which accounts a movement names depends on its type.
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_accounts_check" CHECK (
  ("type" = 'TRANSFER' AND "fromAccountId" IS NOT NULL AND "toAccountId" IS NOT NULL AND "fromAccountId" <> "toAccountId")
  OR ("type" = 'OWNER_WITHDRAWAL' AND "fromAccountId" IS NOT NULL AND "toAccountId" IS NULL)
  OR ("type" = 'OWNER_CONTRIBUTION' AND "fromAccountId" IS NULL AND "toAccountId" IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "treasury_accounts_agencyId_name_key" ON "treasury_accounts"("agencyId", "name");

-- CreateIndex
CREATE INDEX "treasury_movements_agencyId_date_idx" ON "treasury_movements"("agencyId", "date");

-- CreateIndex
CREATE INDEX "treasury_movements_fromAccountId_idx" ON "treasury_movements"("fromAccountId");

-- CreateIndex
CREATE INDEX "treasury_movements_toAccountId_idx" ON "treasury_movements"("toAccountId");

-- CreateIndex
CREATE INDEX "expenses_accountId_idx" ON "expenses"("accountId");

-- CreateIndex
CREATE INDEX "payments_accountId_idx" ON "payments"("accountId");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_accounts" ADD CONSTRAINT "treasury_accounts_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_fromAccountId_fkey" FOREIGN KEY ("fromAccountId") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

