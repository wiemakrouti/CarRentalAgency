import type { Prisma, PrismaClient, TreasuryAccount } from '@prisma/client';
import {
  createTreasuryMovementSchema,
  defaultAccountTypeForMethod,
  type CreateTreasuryAccountInput,
  type CreateTreasuryMovementInput,
  type PaymentMethod,
  type PaymentType,
  type TreasuryAccountType,
  type TreasuryPeriodQuery,
  type UpdateTreasuryAccountInput,
  type UpdateTreasuryMovementInput,
} from '@car-rental/shared';
import { prisma } from '../lib/prisma-client.js';
import { agencyDay, endOfDayExclusive } from '../lib/date-utils.js';
import { AppError } from '../utils/app-error.js';
import { TreasuryRepository } from '../repositories/treasury.repository.js';
import { AuditService } from './audit.service.js';
import type {
  TreasuryLedgerQuery,
  TreasuryMovementListQuery,
} from '../validators/treasury.validator.js';

type Db = PrismaClient | Prisma.TransactionClient;

const UNIQUE_CONSTRAINT_VIOLATION = 'P2002';

// Millime precision (TND has 3 decimals) — keeps float sums from drifting
// into 0.30000000000000004-style values in the API response.
const round3 = (value: number) => Math.round(value * 1000) / 1000;

const ACCOUNT_TYPE_LABELS: Record<TreasuryAccountType, string> = {
  CASH: 'Espèces',
  BANK: 'Banque',
};

function accountNotFound(): AppError {
  return new AppError(404, 'TREASURY_ACCOUNT_NOT_FOUND', 'Compte de trésorerie introuvable.');
}

function nameTaken(): AppError {
  return new AppError(409, 'TREASURY_ACCOUNT_NAME_TAKEN', 'Un compte porte déjà ce nom.');
}

// The DB unique index is case-sensitive; "Caisse" and "caisse" would still
// read as the same account in a dropdown, so names are compared ignoring case.
async function assertNameAvailable(agencyId: string, name: string, exceptId?: string) {
  const clash = await TreasuryRepository.findAccountByName(agencyId, name);
  if (clash && clash.id !== exceptId) throw nameTaken();
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === UNIQUE_CONSTRAINT_VIOLATION
  );
}

// balance = opening + payments in − deposit refunds − expenses
//         + movements in − movements out — all since the opening date.
async function computeBalance(agencyId: string, account: TreasuryAccount, db: Db = prisma) {
  const flows = await TreasuryRepository.sumFlows(agencyId, account.id, account.openingDate, db);
  return round3(
    Number(account.openingBalance) +
      flows.paymentsIn -
      flows.paymentsOut -
      flows.expenses +
      flows.movementsIn -
      flows.movementsOut,
  );
}

async function withBalance(agencyId: string, account: TreasuryAccount) {
  return {
    ...account,
    openingBalance: Number(account.openingBalance),
    balance: await computeBalance(agencyId, account),
  };
}

function toMovementResponse<T extends { amount: Prisma.Decimal }>(movement: T) {
  return { ...movement, amount: Number(movement.amount) };
}

export const TreasuryService = {
  // --- Account resolution (used by payments, expenses, rentals) -----------

  // Validates an account picked by the caller, or falls back to the default
  // one for the payment method / account type. Throws when nothing usable
  // exists, rather than silently leaving money unattached.
  async resolveAccountId(
    agencyId: string,
    options: { accountId?: string | null; method?: PaymentMethod; type?: TreasuryAccountType },
    db: Db = prisma,
  ): Promise<string> {
    if (options.accountId) {
      const account = await TreasuryRepository.findAccountById(agencyId, options.accountId, db);
      if (!account) throw accountNotFound();
      if (account.deactivatedAt) {
        throw new AppError(409, 'TREASURY_ACCOUNT_INACTIVE', `Le compte « ${account.name} » est désactivé.`);
      }
      return account.id;
    }

    const type = options.type ?? (options.method ? defaultAccountTypeForMethod(options.method) : 'CASH');
    const fallback = await TreasuryRepository.findDefaultAccount(agencyId, type, db);
    if (!fallback) {
      throw new AppError(
        409,
        'TREASURY_NO_DEFAULT_ACCOUNT',
        `Aucun compte actif de type « ${ACCOUNT_TYPE_LABELS[type]} ». Créez-en un dans la Trésorerie.`,
      );
    }
    return fallback.id;
  },

  // --- Accounts -----------------------------------------------------------

  // Names and types only — what the payment/expense forms need, open to
  // every member of the agency (no balances).
  async listAccountOptions(agencyId: string) {
    const accounts = await TreasuryRepository.findAccounts(agencyId, { activeOnly: true });
    return accounts.map(({ id, name, type }) => ({ id, name, type }));
  },

  async listAccounts(agencyId: string) {
    const accounts = await TreasuryRepository.findAccounts(agencyId);
    return Promise.all(accounts.map((account) => withBalance(agencyId, account)));
  },

  async getAccount(agencyId: string, id: string) {
    const account = await TreasuryRepository.findAccountById(agencyId, id);
    if (!account) throw accountNotFound();
    return account;
  },

  async createAccount(agencyId: string, input: CreateTreasuryAccountInput, userId: string, ipAddress?: string) {
    await assertNameAvailable(agencyId, input.name);
    try {
      const created = await prisma.$transaction(async (tx) => {
        const account = await TreasuryRepository.createAccount(
          agencyId,
          {
            name: input.name,
            type: input.type,
            openingBalance: input.openingBalance,
            openingDate: input.openingDate ?? agencyDay(),
            // Created by the director with a known starting balance.
            openingConfirmedAt: new Date(),
          },
          tx,
        );
        await AuditService.record(tx, {
          userId,
          action: 'CREATE',
          entityType: 'TreasuryAccount',
          entityId: account.id,
          after: { name: account.name, type: account.type, openingBalance: input.openingBalance },
          ipAddress,
        });
        return account;
      });
      return withBalance(agencyId, created);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw nameTaken();
      }
      throw err;
    }
  },

  async updateAccount(
    agencyId: string,
    id: string,
    input: UpdateTreasuryAccountInput,
    userId: string,
    ipAddress?: string,
  ) {
    const existing = await TreasuryService.getAccount(agencyId, id);
    const touchesOpening = input.openingBalance !== undefined || input.openingDate !== undefined;
    if (input.name !== undefined) await assertNameAvailable(agencyId, input.name, id);
    try {
      const updated = await prisma.$transaction(async (tx) => {
        const account = await TreasuryRepository.updateAccount(
          id,
          {
            name: input.name,
            openingBalance: input.openingBalance,
            openingDate: input.openingDate,
            ...(touchesOpening ? { openingConfirmedAt: new Date() } : {}),
          },
          tx,
        );
        await AuditService.record(tx, {
          userId,
          action: 'UPDATE',
          entityType: 'TreasuryAccount',
          entityId: id,
          before: {
            name: existing.name,
            openingBalance: Number(existing.openingBalance),
            openingDate: existing.openingDate,
          },
          after: {
            name: account.name,
            openingBalance: Number(account.openingBalance),
            openingDate: account.openingDate,
          },
          ipAddress,
        });
        return account;
      });
      return withBalance(agencyId, updated);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw nameTaken();
      }
      throw err;
    }
  },

  // Refused while money is still on the account (it would vanish from the
  // total) and for the last active account of its type (payments of that
  // kind would have nowhere to land by default).
  async deactivateAccount(agencyId: string, id: string, userId: string, ipAddress?: string) {
    const account = await TreasuryService.getAccount(agencyId, id);
    if (account.deactivatedAt) return withBalance(agencyId, account);

    const balance = await computeBalance(agencyId, account);
    if (balance !== 0) {
      throw new AppError(
        409,
        'TREASURY_ACCOUNT_NOT_EMPTY',
        'Ce compte contient encore de l’argent : transférez d’abord son solde vers un autre compte.',
      );
    }
    if ((await TreasuryRepository.countActiveOfType(agencyId, account.type)) <= 1) {
      throw new AppError(
        409,
        'TREASURY_LAST_ACCOUNT_OF_TYPE',
        `C’est le dernier compte actif de type « ${ACCOUNT_TYPE_LABELS[account.type]} » : créez-en un autre avant de le désactiver.`,
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await TreasuryRepository.updateAccount(id, { deactivatedAt: new Date() }, tx);
      await AuditService.record(tx, {
        userId,
        action: 'TREASURY_ACCOUNT_DEACTIVATE',
        entityType: 'TreasuryAccount',
        entityId: id,
        after: { name: result.name },
        ipAddress,
      });
      return result;
    });
    return withBalance(agencyId, updated);
  },

  async reactivateAccount(agencyId: string, id: string, userId: string, ipAddress?: string) {
    const account = await TreasuryService.getAccount(agencyId, id);
    if (!account.deactivatedAt) return withBalance(agencyId, account);

    const updated = await prisma.$transaction(async (tx) => {
      const result = await TreasuryRepository.updateAccount(id, { deactivatedAt: null }, tx);
      await AuditService.record(tx, {
        userId,
        action: 'TREASURY_ACCOUNT_REACTIVATE',
        entityType: 'TreasuryAccount',
        entityId: id,
        after: { name: result.name },
        ipAddress,
      });
      return result;
    });
    return withBalance(agencyId, updated);
  },

  // --- Summary & ledger ---------------------------------------------------

  // Balances are "now" (everything since each account's opening); the
  // movement totals cover the requested period.
  async getSummary(agencyId: string, query: TreasuryPeriodQuery) {
    const [accounts, movementRows, revenueRows] = await Promise.all([
      TreasuryService.listAccounts(agencyId),
      TreasuryRepository.sumMovementsByType(agencyId, query),
      TreasuryRepository.sumRevenueByAccount(agencyId, query),
    ]);
    const active = accounts.filter((account) => !account.deactivatedAt);
    const sumFor = (type: string) =>
      round3(Number(movementRows.find((row) => row.type === type)?._sum.amount ?? 0));
    const totalOfType = (type: TreasuryAccountType) =>
      round3(active.filter((a) => a.type === type).reduce((sum, a) => sum + a.balance, 0));

    // One entry per account (rows come per account × payment type), biggest
    // share first, each with its own per-type detail. A payment on no account
    // (none expected — the migration attached all history) shows as
    // accountId null.
    const revenueGroups = new Map<string | null, { type: PaymentType; amount: number }[]>();
    for (const row of revenueRows) {
      const amount = round3(Number(row._sum.amount ?? 0));
      if (amount === 0) continue;
      const list = revenueGroups.get(row.accountId) ?? [];
      list.push({ type: row.type, amount });
      revenueGroups.set(row.accountId, list);
    }
    const revenueByAccount = [...revenueGroups.entries()]
      .map(([accountId, byType]) => {
        const account = accounts.find((a) => a.id === accountId);
        return {
          accountId,
          name: account?.name ?? null,
          type: account?.type ?? null,
          amount: round3(byType.reduce((sum, t) => sum + t.amount, 0)),
          byType: byType.sort((a, b) => b.amount - a.amount),
        };
      })
      .filter((row) => row.amount !== 0)
      .sort((a, b) => b.amount - a.amount);

    return {
      period: { from: query.from, to: query.to },
      revenue: {
        total: round3(revenueByAccount.reduce((sum, row) => sum + row.amount, 0)),
        byAccount: revenueByAccount,
      },
      accounts,
      totals: {
        cash: totalOfType('CASH'),
        bank: totalOfType('BANK'),
        all: round3(active.reduce((sum, a) => sum + a.balance, 0)),
      },
      movements: {
        transfers: sumFor('TRANSFER'),
        ownerWithdrawals: sumFor('OWNER_WITHDRAWAL'),
        ownerContributions: sumFor('OWNER_CONTRIBUTION'),
      },
      openingPending: active.some((account) => !account.openingConfirmedAt),
    };
  },

  // An account statement: every operation since the opening date, oldest
  // first, each with the balance right after it. Merged in memory from the
  // three sources (payments, expenses, movements) — an agency's volume is a
  // few thousand rows a year, so this stays simple Prisma rather than a raw
  // SQL UNION. A from/to window keeps the running balance correct: entries
  // before `from` are folded into the starting balance.
  async getLedger(agencyId: string, id: string, query: TreasuryLedgerQuery) {
    const account = await TreasuryService.getAccount(agencyId, id);
    const { payments, expenses, movements } = await TreasuryRepository.findAccountOperations(
      agencyId,
      id,
      account.openingDate,
    );

    type Entry = {
      id: string;
      source: 'PAYMENT' | 'EXPENSE' | 'MOVEMENT';
      date: Date;
      recordedAt: Date;
      amount: number;
      details: Record<string, unknown>;
    };

    const entries: Entry[] = [
      ...payments.map((p) => ({
        id: p.id,
        source: 'PAYMENT' as const,
        // Calendar day as the agency sees it, so it sorts with the
        // date-only expenses/movements of the same day.
        date: agencyDay(p.paidAt ?? p.createdAt),
        recordedAt: p.paidAt ?? p.createdAt,
        amount: p.type === 'DEPOSIT_REFUND' ? -Number(p.amount) : Number(p.amount),
        details: {
          paymentType: p.type,
          method: p.method,
          rentalId: p.rental.id,
          rentalNumber: p.rental.rentalNumber,
          clientName: `${p.rental.client.firstName} ${p.rental.client.lastName}`.trim(),
        },
      })),
      ...expenses.map((e) => ({
        id: e.id,
        source: 'EXPENSE' as const,
        date: e.date,
        recordedAt: e.createdAt,
        amount: -Number(e.amount),
        details: {
          category: e.category,
          description: e.description,
          car: e.car ? `${e.car.brand} ${e.car.model} · ${e.car.licensePlate}` : null,
        },
      })),
      ...movements.map((m) => {
        const incoming = m.toAccountId === id;
        return {
          id: m.id,
          source: 'MOVEMENT' as const,
          date: m.date,
          recordedAt: m.createdAt,
          amount: incoming ? Number(m.amount) : -Number(m.amount),
          details: {
            movementType: m.type,
            counterpartAccount: incoming ? (m.fromAccount?.name ?? null) : (m.toAccount?.name ?? null),
            note: m.note,
          },
        };
      }),
    ].sort((a, b) => a.date.getTime() - b.date.getTime() || a.recordedAt.getTime() - b.recordedAt.getTime());

    const from = query.from && query.from > account.openingDate ? query.from : account.openingDate;
    const toExclusive = query.to ? endOfDayExclusive(query.to) : null;

    let running = Number(account.openingBalance);
    let startingBalance = running;
    const visible: Array<Omit<Entry, 'recordedAt'> & { balanceAfter: number }> = [];
    for (const entry of entries) {
      if (toExclusive && entry.date >= toExclusive) break;
      running = round3(running + entry.amount);
      if (entry.date < from) {
        startingBalance = running;
        continue;
      }
      visible.push({
        id: entry.id,
        source: entry.source,
        date: entry.date,
        amount: round3(entry.amount),
        details: entry.details,
        balanceAfter: running,
      });
    }

    return {
      account: { ...account, openingBalance: Number(account.openingBalance) },
      period: { from, to: query.to ?? null },
      startingBalance: round3(startingBalance),
      endingBalance: round3(running),
      // Most recent first for display; balanceAfter is already computed.
      entries: visible.reverse(),
    };
  },

  // --- Movements ----------------------------------------------------------

  async listMovements(agencyId: string, query: TreasuryMovementListQuery) {
    const { items, total } = await TreasuryRepository.findMovements(agencyId, query);
    return { items: items.map(toMovementResponse), total, page: query.page, pageSize: query.pageSize };
  },

  async getMovement(agencyId: string, id: string, options?: { includeArchived?: boolean }) {
    const movement = await TreasuryRepository.findMovementById(agencyId, id, options);
    if (!movement) {
      throw new AppError(404, 'TREASURY_MOVEMENT_NOT_FOUND', 'Mouvement introuvable.');
    }
    return movement;
  },

  async createMovement(agencyId: string, input: CreateTreasuryMovementInput, userId: string, ipAddress?: string) {
    const movement = await prisma.$transaction(async (tx) => {
      const fromAccountId = input.fromAccountId
        ? await TreasuryService.resolveAccountId(agencyId, { accountId: input.fromAccountId }, tx)
        : null;
      const toAccountId = input.toAccountId
        ? await TreasuryService.resolveAccountId(agencyId, { accountId: input.toAccountId }, tx)
        : null;

      const created = await TreasuryRepository.createMovement(
        agencyId,
        {
          type: input.type,
          amount: input.amount,
          date: input.date,
          note: input.note ?? null,
          // Only the side(s) the type uses — the schema already required them.
          fromAccountId: input.type === 'OWNER_CONTRIBUTION' ? null : fromAccountId,
          toAccountId: input.type === 'OWNER_WITHDRAWAL' ? null : toAccountId,
          createdById: userId,
        },
        tx,
      );
      await AuditService.record(tx, {
        userId,
        action: 'CREATE',
        entityType: 'TreasuryMovement',
        entityId: created.id,
        after: {
          type: created.type,
          amount: Number(created.amount),
          from: created.fromAccount?.name ?? null,
          to: created.toAccount?.name ?? null,
          note: created.note,
        },
        ipAddress,
      });
      return created;
    });
    return toMovementResponse(movement);
  },

  // The only way to fix a mistake (there is no balance adjustment): correct
  // the amount/date/accounts, or archive the movement and record it again.
  async updateMovement(
    agencyId: string,
    id: string,
    input: UpdateTreasuryMovementInput,
    userId: string,
    ipAddress?: string,
  ) {
    const existing = await TreasuryService.getMovement(agencyId, id);

    // Re-check the type ↔ accounts rule against the merged result.
    const merged = createTreasuryMovementSchema.safeParse({
      type: existing.type,
      amount: input.amount ?? Number(existing.amount),
      date: input.date ?? existing.date,
      fromAccountId: input.fromAccountId !== undefined ? input.fromAccountId : existing.fromAccountId,
      toAccountId: input.toAccountId !== undefined ? input.toAccountId : existing.toAccountId,
      note: input.note !== undefined ? input.note : existing.note,
    });
    if (!merged.success) {
      throw new AppError(400, 'VALIDATION_ERROR', merged.error.issues[0]?.message ?? 'Mouvement invalide.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Only a newly picked account has to be active; keeping a since-
      // deactivated one on an old movement is fine.
      for (const key of ['fromAccountId', 'toAccountId'] as const) {
        const next = input[key];
        if (next && next !== existing[key]) {
          await TreasuryService.resolveAccountId(agencyId, { accountId: next }, tx);
        }
      }

      const result = await TreasuryRepository.updateMovement(
        id,
        {
          amount: merged.data.amount,
          date: merged.data.date,
          note: merged.data.note ?? null,
          fromAccountId: existing.type === 'OWNER_CONTRIBUTION' ? null : merged.data.fromAccountId,
          toAccountId: existing.type === 'OWNER_WITHDRAWAL' ? null : merged.data.toAccountId,
        },
        tx,
      );
      await AuditService.record(tx, {
        userId,
        action: 'UPDATE',
        entityType: 'TreasuryMovement',
        entityId: id,
        before: {
          type: existing.type,
          amount: Number(existing.amount),
          date: existing.date,
          from: existing.fromAccount?.name ?? null,
          to: existing.toAccount?.name ?? null,
          note: existing.note,
        },
        after: {
          type: result.type,
          amount: Number(result.amount),
          date: result.date,
          from: result.fromAccount?.name ?? null,
          to: result.toAccount?.name ?? null,
          note: result.note,
        },
        ipAddress,
      });
      return result;
    });
    return toMovementResponse(updated);
  },

  async archiveMovement(agencyId: string, id: string, userId: string, ipAddress?: string) {
    const existing = await TreasuryService.getMovement(agencyId, id);
    const archived = await prisma.$transaction(async (tx) => {
      const result = await TreasuryRepository.archiveMovement(id, tx);
      await AuditService.record(tx, {
        userId,
        action: 'DELETE',
        entityType: 'TreasuryMovement',
        entityId: id,
        before: { type: existing.type, amount: Number(existing.amount) },
        ipAddress,
      });
      return result;
    });
    return toMovementResponse(archived);
  },

  async restoreMovement(agencyId: string, id: string, userId: string, ipAddress?: string) {
    const existing = await TreasuryService.getMovement(agencyId, id, { includeArchived: true });
    const restored = await prisma.$transaction(async (tx) => {
      const result = await TreasuryRepository.restoreMovement(id, tx);
      await AuditService.record(tx, {
        userId,
        action: 'RESTORE',
        entityType: 'TreasuryMovement',
        entityId: id,
        after: { type: existing.type, amount: Number(existing.amount) },
        ipAddress,
      });
      return result;
    });
    return toMovementResponse(restored);
  },
};
