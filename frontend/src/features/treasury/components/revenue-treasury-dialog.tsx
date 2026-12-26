import { useState } from 'react';
import type { TreasuryMovementType } from '@car-rental/shared';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  MoreHorizontal,
  Plus,
  UserRound,
} from 'lucide-react';

import { useFormatMoney } from '@/hooks/use-format-money';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { LoadingState } from '@/components/common/loading-state';
import { ErrorState } from '@/components/common/error-state';
import { PAYMENT_TYPE_LABELS } from '@/features/finances/lib/finance-labels';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import type { TreasuryAccount, TreasurySummary } from '../api/treasury.api';
import { useToggleTreasuryAccountMutation, useTreasurySummaryQuery } from '../hooks/use-treasury';
import {
  ACCOUNT_TYPE_ICONS,
  ACCOUNT_TYPE_LABELS,
  MOVEMENT_TYPE_ACTIONS,
  MOVEMENT_TYPE_ICONS,
  formatDay,
} from '../lib/treasury-labels';
import { AccountFormDialog } from './account-form-dialog';
import { AccountLedgerDialog } from './account-ledger-dialog';
import { MovementFormDialog } from './movement-form-dialog';
import { MovementsList } from './movements-list';

const OWNER_ACTIONS = ['OWNER_WITHDRAWAL', 'OWNER_CONTRIBUTION'] as const satisfies readonly TreasuryMovementType[];
const TransferIcon = MOVEMENT_TYPE_ICONS.TRANSFER;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiClientError ? err.message : fallback;
}

type AccountCardProps = {
  account: TreasuryAccount;
  onOpenLedger: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
};

function AccountCard({ account, onOpenLedger, onEdit, onToggleActive }: AccountCardProps) {
  const formatMoney = useFormatMoney();
  const Icon = ACCOUNT_TYPE_ICONS[account.type];
  const inactive = Boolean(account.deactivatedAt);

  return (
    <article
      className={cn(
        'relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs transition-colors hover:bg-muted/30',
        inactive && 'opacity-60',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-700 dark:text-primary">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          {/* Stretched over the card: tapping anywhere opens the statement. */}
          <button
            type="button"
            onClick={onOpenLedger}
            className="block w-full truncate text-left text-sm font-semibold after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {account.name}
          </button>
          <p className="text-xs text-muted-foreground">{ACCOUNT_TYPE_LABELS[account.type]}</p>
        </div>
        <div className="relative z-10 -mr-1.5 -mt-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Actions du compte ${account.name}`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onOpenLedger}>Voir le relevé</DropdownMenuItem>
              {/* A deactivated account is frozen: reactivate it first to edit it. */}
              {!inactive && <DropdownMenuItem onClick={onEdit}>Modifier</DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onToggleActive}
                className={inactive ? 'text-success focus:text-success' : 'text-destructive focus:text-destructive'}
              >
                {inactive ? 'Réactiver' : 'Désactiver'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className={cn('text-2xl font-bold tabular-nums', account.balance < 0 && 'text-destructive')}>
        {formatMoney(account.balance)}
      </p>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {inactive ? (
          <Badge variant="secondary">Désactivé</Badge>
        ) : account.openingConfirmedAt ? (
          <span>
            Ouverture : {formatMoney(account.openingBalance)} au {formatDay(account.openingDate)}
          </span>
        ) : (
          <Badge variant="warning">Solde d&apos;ouverture à saisir</Badge>
        )}
        {account.balance < 0 && !inactive && <Badge variant="destructive">Solde négatif</Badge>}
      </div>
    </article>
  );
}

type RevenueRow = TreasurySummary['revenue']['byAccount'][number];

// Torn-paper bottom edge of the cash receipt: 12 teeth, 9px deep.
const RECEIPT_EDGE = (() => {
  const teeth = 12;
  const points = ['0 0', '100% 0'];
  for (let i = teeth * 2; i >= 0; i -= 1) {
    const x = ((i / (teeth * 2)) * 100).toFixed(2);
    points.push(`${x}% ${i % 2 === 0 ? '100%' : 'calc(100% - 9px)'}`);
  }
  return `polygon(${points.join(', ')})`;
})();

function sharePercent(amount: number, total: number): number {
  return total > 0 ? Math.round((amount / total) * 100) : 0;
}

// A cash account (or money on no account) — an amber thermal-paper receipt
// listing what was cashed in, by payment type.
function CashReceipt({ row, share }: { row: RevenueRow; share: number }) {
  const formatMoney = useFormatMoney();

  return (
    <div className="drop-shadow-[0_8px_14px_rgba(146,90,10,0.28)]">
      <div
        className="flex h-full flex-col gap-3 rounded-t-xl bg-gradient-to-b from-[#FDE7B0] to-[#F8D27C] px-5 pb-6 pt-4 font-mono text-[#6B3F05]"
        style={{ clipPath: RECEIPT_EDGE }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-extrabold uppercase tracking-[0.12em]">
            {row.name ?? 'Sans compte'}
          </span>
          <span className="shrink-0 text-[11px] uppercase opacity-70">
            {row.type ? ACCOUNT_TYPE_LABELS[row.type] : '—'}
          </span>
        </div>
        <div className="border-t-2 border-dashed border-[#6B3F05]/30" />
        <ul className="flex-1 space-y-1 text-xs opacity-85">
          {row.byType.map((line) => (
            <li key={line.type} className="flex justify-between gap-3">
              <span className="truncate uppercase">{PAYMENT_TYPE_LABELS[line.type]}</span>
              <span className="shrink-0 tabular-nums">{formatMoney(line.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="border-t-2 border-dashed border-[#6B3F05]/30" />
        <div className="flex items-end justify-between gap-2">
          <span className="text-2xl font-extrabold tabular-nums text-[#3D2402]">{formatMoney(row.amount)}</span>
          <span className="rounded-full bg-white/60 px-2.5 py-1 font-sans text-[13px] font-bold">{share} %</span>
        </div>
      </div>
    </div>
  );
}

// A bank account — a navy payment card with a gold chip.
function BankCard({ row, share }: { row: RevenueRow; share: number }) {
  const formatMoney = useFormatMoney();
  const Icon = ACCOUNT_TYPE_ICONS.BANK;

  return (
    <div className="relative flex min-h-44 flex-col justify-between gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[#131722] to-[#1E3D9C] px-5 py-5 text-white shadow-md">
      <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/[0.07]" />
      <div className="pointer-events-none absolute -top-24 right-10 h-48 w-48 rounded-full bg-white/5" />
      <div className="relative flex items-center justify-between gap-2">
        <span className="truncate text-[13px] font-semibold uppercase tracking-[0.08em] opacity-85">{row.name}</span>
        <Icon className="h-5 w-5 shrink-0" />
      </div>
      <div className="relative flex items-center gap-3.5">
        <span className="h-7 w-[38px] shrink-0 rounded-md bg-gradient-to-br from-[#F5D27A] to-[#C9962E]" />
        <span className="truncate text-xs opacity-75">
          {row.byType.map((line) => PAYMENT_TYPE_LABELS[line.type]).join(' · ')}
        </span>
      </div>
      <div className="relative flex items-end justify-between gap-2">
        <span className="text-[28px] font-extrabold leading-none tracking-tight tabular-nums">
          {formatMoney(row.amount)}
        </span>
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-[13px] font-semibold">{share} %</span>
      </div>
    </div>
  );
}

// Part 1 — the period's "Revenus", split by the account the money landed
// in. Same figure as the Résumé's card, so the two never seem to disagree.
function RevenueBreakdown({ revenue }: { revenue: TreasurySummary['revenue'] }) {
  const formatMoney = useFormatMoney();

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Revenus par compte</h2>
        <p className="text-sm text-muted-foreground">
          Total encaissé{' '}
          <span className="text-base font-extrabold tabular-nums text-foreground">{formatMoney(revenue.total)}</span>
        </p>
      </div>

      {revenue.byAccount.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun revenu encaissé sur la période.</p>
      ) : (
        <div
          className={cn(
            'grid gap-5 sm:grid-cols-2',
            revenue.byAccount.length > 2 && 'lg:grid-cols-3',
          )}
        >
          {revenue.byAccount.map((row) => {
            const share = sharePercent(row.amount, revenue.total);
            return row.type === 'BANK' ? (
              <BankCard key={row.accountId ?? 'none'} row={row} share={share} />
            ) : (
              <CashReceipt key={row.accountId ?? 'none'} row={row} share={share} />
            );
          })}
        </div>
      )}
    </section>
  );
}

// Both owner actions use the app's blue (solid for the withdrawal, the most
// frequent one; light for the contribution), with an arrow and a caption
// saying which way the money goes.
const OWNER_ACTION_STYLES: Record<
  (typeof OWNER_ACTIONS)[number],
  { icon: typeof ArrowUpRight; caption: string; className: string; iconClassName: string }
> = {
  OWNER_WITHDRAWAL: {
    icon: ArrowUpRight,
    caption: 'Agence → propriétaire',
    className: 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
    iconClassName: 'bg-white/20',
  },
  OWNER_CONTRIBUTION: {
    icon: ArrowDownLeft,
    caption: 'Propriétaire → agence',
    className: 'border-primary/25 bg-primary/5 text-primary hover:bg-primary/10',
    iconClassName: 'bg-primary',
  },
};

// The owner sits apart from the accounts ("hors trésorerie"): what they took
// out of / put back into the agency over the period. Already reflected in
// the balances above, never added to them.
function OwnerBand({
  movements,
  onAction,
}: {
  movements: TreasurySummary['movements'];
  onAction: (type: TreasuryMovementType) => void;
}) {
  const formatMoney = useFormatMoney();

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span>Hors trésorerie</span>
        <span className="flex-1 border-t border-dashed border-border" />
      </div>
      <div className="flex flex-col gap-4 rounded-2xl border-[1.5px] border-dashed border-border bg-muted/40 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 sm:min-w-44">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <UserRound className="h-[18px] w-[18px]" />
          </span>
          <div>
            <p className="text-sm font-semibold">Propriétaire</p>
            <p className="text-xs text-muted-foreground">Sur la période</p>
          </div>
        </div>
        <dl className="flex flex-1 gap-8">
          <div>
            <dt className="text-xs text-muted-foreground">Prélevé</dt>
            <dd className="text-lg font-bold tabular-nums">{formatMoney(movements.ownerWithdrawals)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Apporté</dt>
            <dd className="text-lg font-bold tabular-nums">{formatMoney(movements.ownerContributions)}</dd>
          </div>
        </dl>
        <div className="grid gap-2 min-[440px]:grid-cols-2 sm:flex">
          {OWNER_ACTIONS.map((type) => {
            const { icon: Icon, caption, className, iconClassName } = OWNER_ACTION_STYLES[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => onAction(type)}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl border py-2 pl-2 pr-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  className,
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white',
                    iconClassName,
                  )}
                >
                  <Icon className="h-4 w-4" strokeWidth={2.5} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{MOVEMENT_TYPE_ACTIONS[type]}</span>
                  <span className="block text-[11px] opacity-75">{caption}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type RevenueTreasuryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The Résumé's period — the revenue split and the owner's withdrawals
  // follow it; balances are always "today".
  from: string;
  to: string;
};

// Opened by clicking the Résumé's "Revenus" card (director only): where the
// revenue went, then where the money physically is now. See
// docs/business-rules.md § Trésorerie.
export function RevenueTreasuryDialog({ open, onOpenChange, from, to }: RevenueTreasuryDialogProps) {
  const { data, isLoading, isError, refetch } = useTreasurySummaryQuery(from, to, open);
  const toggleMutation = useToggleTreasuryAccountMutation();

  const [movementType, setMovementType] = useState<TreasuryMovementType | null>(null);
  const [accountForm, setAccountForm] = useState<{ open: boolean; account?: TreasuryAccount }>({ open: false });
  const [ledgerAccount, setLedgerAccount] = useState<TreasuryAccount | null>(null);

  const firstUnconfirmed = data?.accounts.find((a) => !a.deactivatedAt && !a.openingConfirmedAt);

  async function toggleActive(account: TreasuryAccount) {
    const activate = Boolean(account.deactivatedAt);
    try {
      await toggleMutation.mutateAsync({ id: account.id, active: activate });
      toast.success(activate ? 'Compte réactivé.' : 'Compte désactivé.');
    } catch (err) {
      toast.error(errorMessage(err, 'Action impossible.'));
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[90dvh] max-w-5xl flex-col">
          <DialogHeader>
            <DialogTitle>Trésorerie</DialogTitle>
            <DialogDescription>
              {formatDay(from)} → {formatDay(to)}
            </DialogDescription>
          </DialogHeader>

          <div className="-m-1 min-h-0 flex-1 space-y-5 overflow-y-auto p-1">
            {isLoading && <LoadingState message="Calcul des soldes..." />}
            {isError && <ErrorState onRetry={() => refetch()} />}

            {data && (
              <>
                <RevenueBreakdown revenue={data.revenue} />

                {data.openingPending && firstUnconfirmed && (
                  <Alert className="border-warning/40 bg-warning/10">
                    <AlertTriangle className="h-4 w-4 text-warning" />
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                      <span>
                        Saisissez vos soldes réels (caisse comptée, relevé bancaire) pour que les soldes affichés
                        correspondent à l&apos;argent réellement disponible.
                      </span>
                      <Button size="sm" onClick={() => setAccountForm({ open: true, account: firstUnconfirmed })}>
                        Saisir « {firstUnconfirmed.name} »
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold">Comptes</h2>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => setMovementType('TRANSFER')}>
                        <TransferIcon className="h-4 w-4" />
                        {MOVEMENT_TYPE_ACTIONS.TRANSFER}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setAccountForm({ open: true })}>
                        <Plus className="h-4 w-4" />
                        Nouveau compte
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {data.accounts.map((account) => (
                      <AccountCard
                        key={account.id}
                        account={account}
                        onOpenLedger={() => setLedgerAccount(account)}
                        onEdit={() => setAccountForm({ open: true, account })}
                        onToggleActive={() => toggleActive(account)}
                      />
                    ))}
                  </div>

                  <OwnerBand movements={data.movements} onAction={setMovementType} />
                </section>

                <MovementsList />
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <MovementFormDialog
        open={movementType !== null}
        onOpenChange={(isOpen) => !isOpen && setMovementType(null)}
        type={movementType ?? 'TRANSFER'}
      />
      <AccountFormDialog
        open={accountForm.open}
        onOpenChange={(isOpen) => setAccountForm((prev) => ({ ...prev, open: isOpen }))}
        account={accountForm.account}
      />
      <AccountLedgerDialog
        accountId={ledgerAccount?.id ?? null}
        accountName={ledgerAccount?.name ?? ''}
        onOpenChange={(isOpen) => !isOpen && setLedgerAccount(null)}
      />
    </>
  );
}
