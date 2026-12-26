import type { Prisma, PrismaClient, TreasuryAccountType } from '@prisma/client';
import { REVENUE_PAYMENT_TYPES } from '@car-rental/shared';
import { prisma } from '../lib/prisma-client.js';
import { agencyDay, agencyDayStart, endOfDayExclusive } from '../lib/date-utils.js';
import { archive, notDeleted, restore } from './soft-delete.js';
import type { TreasuryMovementListQuery } from '../validators/treasury.validator.js';

type Db = PrismaClient | Prisma.TransactionClient;

// The two accounts every agency starts with (registration, migration
// backfill, seed) — enough to work on day one without any setup.
export const DEFAULT_TREASURY_ACCOUNTS: ReadonlyArray<{ name: string; type: TreasuryAccountType }> = [
  { name: 'Caisse', type: 'CASH' },
  { name: 'Banque', type: 'BANK' },
];

// A payment's real-world date is paidAt (a timestamp); createdAt only
// stands in when it is missing. `since` is a calendar day (UTC midnight), so
// it is compared from the instant that day starts in the agency's timezone.
// Prisma can't COALESCE in a where clause, so both cases are spelled out.
function paymentSince(since: Date): Prisma.PaymentWhereInput {
  const start = agencyDayStart(since);
  return {
    OR: [{ paidAt: { gte: start } }, { paidAt: null, createdAt: { gte: start } }],
  };
}

const MOVEMENT_INCLUDE = {
  fromAccount: { select: { id: true, name: true, type: true } },
  toAccount: { select: { id: true, name: true, type: true } },
  createdBy: { select: { id: true, fullName: true } },
} as const;

export const TreasuryRepository = {
  // --- Accounts -----------------------------------------------------------

  createDefaultAccounts(agencyId: string, db: Db = prisma) {
    return db.treasuryAccount.createMany({
      data: DEFAULT_TREASURY_ACCOUNTS.map((account) => ({ ...account, agencyId, openingDate: agencyDay() })),
    });
  },

  findAccounts(agencyId: string, options?: { activeOnly?: boolean }, db: Db = prisma) {
    return db.treasuryAccount.findMany({
      where: { agencyId, ...(options?.activeOnly ? { deactivatedAt: null } : {}) },
      orderBy: [{ deactivatedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    });
  },

  findAccountById(agencyId: string, id: string, db: Db = prisma) {
    return db.treasuryAccount.findFirst({ where: { id, agencyId } });
  },

  findAccountByName(agencyId: string, name: string, db: Db = prisma) {
    return db.treasuryAccount.findFirst({
      where: { agencyId, name: { equals: name, mode: 'insensitive' } },
    });
  },

  // The oldest active account of a type — where a payment lands when the
  // caller doesn't pick one.
  findDefaultAccount(agencyId: string, type: TreasuryAccountType, db: Db = prisma) {
    return db.treasuryAccount.findFirst({
      where: { agencyId, type, deactivatedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  },

  countActiveOfType(agencyId: string, type: TreasuryAccountType, db: Db = prisma) {
    return db.treasuryAccount.count({ where: { agencyId, type, deactivatedAt: null } });
  },

  createAccount(agencyId: string, data: Omit<Prisma.TreasuryAccountUncheckedCreateInput, 'agencyId'>, db: Db = prisma) {
    return db.treasuryAccount.create({ data: { ...data, agencyId } });
  },

  updateAccount(id: string, data: Prisma.TreasuryAccountUncheckedUpdateInput, db: Db = prisma) {
    return db.treasuryAccount.update({ where: { id }, data });
  },

  // Every flow on one account since `since` (its opening date), as the
  // totals the balance formula needs. Deposits count as money in (the cash
  // is physically there even though it isn't revenue); only COMPLETED
  // payments count — PENDING was never collected, REFUNDED went back.
  async sumFlows(agencyId: string, accountId: string, since: Date, db: Db = prisma) {
    const [paymentRows, expenses, movementsIn, movementsOut] = await Promise.all([
      db.payment.groupBy({
        by: ['type'],
        where: notDeleted<Prisma.PaymentWhereInput>({
          agencyId,
          accountId,
          status: 'COMPLETED',
          ...paymentSince(since),
        }),
        _sum: { amount: true },
      }),
      db.expense.aggregate({
        where: notDeleted<Prisma.ExpenseWhereInput>({ agencyId, accountId, date: { gte: since } }),
        _sum: { amount: true },
      }),
      db.treasuryMovement.aggregate({
        where: notDeleted<Prisma.TreasuryMovementWhereInput>({
          agencyId,
          toAccountId: accountId,
          date: { gte: since },
        }),
        _sum: { amount: true },
      }),
      db.treasuryMovement.aggregate({
        where: notDeleted<Prisma.TreasuryMovementWhereInput>({
          agencyId,
          fromAccountId: accountId,
          date: { gte: since },
        }),
        _sum: { amount: true },
      }),
    ]);

    let paymentsIn = 0;
    let paymentsOut = 0;
    for (const row of paymentRows) {
      const amount = Number(row._sum.amount ?? 0);
      if (row.type === 'DEPOSIT_REFUND') paymentsOut += amount;
      else paymentsIn += amount;
    }

    return {
      paymentsIn,
      paymentsOut,
      expenses: Number(expenses._sum.amount ?? 0),
      movementsIn: Number(movementsIn._sum.amount ?? 0),
      movementsOut: Number(movementsOut._sum.amount ?? 0),
    };
  },

  // Raw rows behind an account statement (see TreasuryService.getLedger).
  async findAccountOperations(agencyId: string, accountId: string, since: Date, db: Db = prisma) {
    const [payments, expenses, movements] = await Promise.all([
      db.payment.findMany({
        where: notDeleted<Prisma.PaymentWhereInput>({
          agencyId,
          accountId,
          status: 'COMPLETED',
          ...paymentSince(since),
        }),
        select: {
          id: true,
          amount: true,
          type: true,
          method: true,
          paidAt: true,
          createdAt: true,
          rental: {
            select: {
              id: true,
              rentalNumber: true,
              client: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
      db.expense.findMany({
        where: notDeleted<Prisma.ExpenseWhereInput>({ agencyId, accountId, date: { gte: since } }),
        select: {
          id: true,
          amount: true,
          category: true,
          description: true,
          date: true,
          createdAt: true,
          car: { select: { brand: true, model: true, licensePlate: true } },
        },
      }),
      db.treasuryMovement.findMany({
        where: notDeleted<Prisma.TreasuryMovementWhereInput>({
          agencyId,
          date: { gte: since },
          OR: [{ fromAccountId: accountId }, { toAccountId: accountId }],
        }),
        include: MOVEMENT_INCLUDE,
      }),
    ]);
    return { payments, expenses, movements };
  },

  // --- Movements ----------------------------------------------------------

  async findMovements(agencyId: string, query: TreasuryMovementListQuery, db: Db = prisma) {
    const where = notDeleted<Prisma.TreasuryMovementWhereInput>(
      {
        agencyId,
        type: query.type,
        ...(query.accountId
          ? { OR: [{ fromAccountId: query.accountId }, { toAccountId: query.accountId }] }
          : {}),
      },
      { includeArchived: query.includeArchived },
    );
    const [items, total] = await Promise.all([
      db.treasuryMovement.findMany({
        where,
        include: MOVEMENT_INCLUDE,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      db.treasuryMovement.count({ where }),
    ]);
    return { items, total };
  },

  findMovementById(agencyId: string, id: string, options?: { includeArchived?: boolean }, db: Db = prisma) {
    return db.treasuryMovement.findFirst({
      where: notDeleted({ id, agencyId }, options),
      include: MOVEMENT_INCLUDE,
    });
  },

  createMovement(agencyId: string, data: Omit<Prisma.TreasuryMovementUncheckedCreateInput, 'agencyId'>, db: Db = prisma) {
    return db.treasuryMovement.create({ data: { ...data, agencyId }, include: MOVEMENT_INCLUDE });
  },

  updateMovement(id: string, data: Prisma.TreasuryMovementUncheckedUpdateInput, db: Db = prisma) {
    return db.treasuryMovement.update({ where: { id }, data, include: MOVEMENT_INCLUDE });
  },

  archiveMovement(id: string, db: Db = prisma) {
    return db.treasuryMovement.update({ where: { id }, data: archive(), include: MOVEMENT_INCLUDE });
  },

  restoreMovement(id: string, db: Db = prisma) {
    return db.treasuryMovement.update({ where: { id }, data: restore(), include: MOVEMENT_INCLUDE });
  },

  // Résumé of the period: owner withdrawals/contributions and transfers.
  // The Résumé's "Revenus" split by the account the money landed in. Same
  // filter as FinanceSummaryService's revenue (COMPLETED, revenue types,
  // bounded by createdAt) so the parts add up to that exact figure.
  sumRevenueByAccount(agencyId: string, range: { from: Date; to: Date }, db: Db = prisma) {
    return db.payment.groupBy({
      by: ['accountId', 'type'],
      where: notDeleted<Prisma.PaymentWhereInput>({
        agencyId,
        status: 'COMPLETED',
        type: { in: [...REVENUE_PAYMENT_TYPES] },
        createdAt: { gte: range.from, lt: endOfDayExclusive(range.to) },
      }),
      _sum: { amount: true },
    });
  },

  sumMovementsByType(agencyId: string, range: { from: Date; to: Date }, db: Db = prisma) {
    return db.treasuryMovement.groupBy({
      by: ['type'],
      where: notDeleted<Prisma.TreasuryMovementWhereInput>({
        agencyId,
        date: { gte: range.from, lt: endOfDayExclusive(range.to) },
      }),
      _sum: { amount: true },
    });
  },
};
