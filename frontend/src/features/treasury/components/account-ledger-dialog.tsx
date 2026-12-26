import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Receipt, Wallet } from 'lucide-react';

import { useFormatMoney } from '@/hooks/use-format-money';
import { DateRangeFilter } from '@/components/common/date-range-filter';
import { LoadingState } from '@/components/common/loading-state';
import { ErrorState } from '@/components/common/error-state';
import { computeDateRangePreset, type DateRange } from '@/lib/date-range';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EXPENSE_CATEGORY_LABELS, PAYMENT_TYPE_LABELS } from '@/features/finances/lib/finance-labels';

import type { TreasuryLedgerEntry } from '../api/treasury.api';
import { useTreasuryLedgerQuery } from '../hooks/use-treasury';
import { MOVEMENT_TYPE_ICONS, MOVEMENT_TYPE_LABELS, formatDay } from '../lib/treasury-labels';

type AccountLedgerDialogProps = {
  accountId: string | null;
  accountName: string;
  onOpenChange: (open: boolean) => void;
};

// What a statement line says, in the agency's own words.
function describeEntry(entry: TreasuryLedgerEntry): { title: string; detail: string | null } {
  const d = entry.details;
  if (entry.source === 'PAYMENT') {
    return {
      title: d.paymentType ? PAYMENT_TYPE_LABELS[d.paymentType] : 'Paiement',
      detail: [d.rentalNumber, d.clientName].filter(Boolean).join(' · ') || null,
    };
  }
  if (entry.source === 'EXPENSE') {
    const category = d.category ? EXPENSE_CATEGORY_LABELS[d.category] : 'Dépense';
    const title = d.category === 'OTHER' && d.description ? d.description : `Dépense · ${category}`;
    return { title, detail: d.car ?? (d.category !== 'OTHER' && d.description ? d.description : null) };
  }
  const movementLabel = d.movementType ? MOVEMENT_TYPE_LABELS[d.movementType] : 'Mouvement';
  const counterpart =
    d.movementType === 'TRANSFER' && d.counterpartAccount
      ? `${entry.amount >= 0 ? 'Depuis' : 'Vers'} ${d.counterpartAccount}`
      : null;
  return { title: movementLabel, detail: [counterpart, d.note].filter(Boolean).join(' · ') || null };
}

function entryIcon(entry: TreasuryLedgerEntry) {
  if (entry.source === 'MOVEMENT' && entry.details.movementType) return MOVEMENT_TYPE_ICONS[entry.details.movementType];
  if (entry.source === 'EXPENSE') return Receipt;
  return entry.amount >= 0 ? ArrowDownLeft : ArrowUpRight;
}

// Relevé de compte: every operation on one account, newest first, each with
// the balance right after it.
export function AccountLedgerDialog({ accountId, accountName, onOpenChange }: AccountLedgerDialogProps) {
  const formatMoney = useFormatMoney();
  const [range, setRange] = useState<DateRange>(computeDateRangePreset('this_month'));
  const { data, isLoading, isError, refetch } = useTreasuryLedgerQuery(accountId, {
    from: range.from,
    to: range.to,
  });

  return (
    <Dialog open={Boolean(accountId)} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] max-w-2xl flex-col" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" />
            Relevé · {accountName}
          </DialogTitle>
        </DialogHeader>

        <DateRangeFilter value={range} onChange={setRange} allowAllTime />

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {isLoading && <LoadingState message="Chargement du relevé..." />}
          {isError && <ErrorState onRetry={() => refetch()} />}
          {data && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Solde au début</p>
                  <p className="font-semibold tabular-nums">{formatMoney(data.startingBalance)}</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Solde à la fin</p>
                  <p
                    className={cn(
                      'font-semibold tabular-nums',
                      data.endingBalance < 0 && 'text-destructive',
                    )}
                  >
                    {formatMoney(data.endingBalance)}
                  </p>
                </div>
              </div>

              {data.entries.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Aucune opération sur cette période.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {data.entries.map((entry) => {
                    const { title, detail } = describeEntry(entry);
                    const Icon = entryIcon(entry);
                    const isIn = entry.amount >= 0;
                    return (
                      <li key={`${entry.source}-${entry.id}`} className="flex items-center gap-3 px-3 py-2.5">
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                            isIn ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive',
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium sm:truncate">{title}</p>
                          <p className="text-xs text-muted-foreground sm:truncate">
                            {formatDay(entry.date)}
                            {detail ? ` · ${detail}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p
                            className={cn(
                              'text-sm font-semibold tabular-nums',
                              isIn ? 'text-success' : 'text-destructive',
                            )}
                          >
                            {isIn ? '+' : '−'}
                            {formatMoney(Math.abs(entry.amount))}
                          </p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {formatMoney(entry.balanceAfter)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
