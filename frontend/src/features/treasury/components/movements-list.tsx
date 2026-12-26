import { useState } from 'react';
import { ArrowLeftRight, MoreHorizontal } from 'lucide-react';

import { useFormatMoney } from '@/hooks/use-format-money';
import { LoadingState } from '@/components/common/loading-state';
import { ErrorState } from '@/components/common/error-state';
import { Pagination } from '@/components/common/pagination';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import type { TreasuryMovement } from '../api/treasury.api';
import { useTreasuryMovementsQuery } from '../hooks/use-treasury';
import { MOVEMENT_TYPE_ICONS, MOVEMENT_TYPE_LABELS, formatDay } from '../lib/treasury-labels';
import { MovementFormDialog } from './movement-form-dialog';

const PAGE_SIZE = 10;

function describeAccounts(movement: TreasuryMovement): string {
  if (movement.type === 'TRANSFER') {
    return `${movement.fromAccount?.name ?? '—'} → ${movement.toAccount?.name ?? '—'}`;
  }
  if (movement.type === 'OWNER_WITHDRAWAL') return `Depuis ${movement.fromAccount?.name ?? '—'}`;
  return `Vers ${movement.toAccount?.name ?? '—'}`;
}

// Transfers, owner withdrawals and contributions — newest first. With no
// balance adjustment, correcting a wrong movement is how a mistake gets
// fixed (archiving is not offered).
export function MovementsList() {
  const formatMoney = useFormatMoney();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useTreasuryMovementsQuery({
    page,
    pageSize: PAGE_SIZE,
  });

  const [editing, setEditing] = useState<TreasuryMovement | null>(null);

  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Mouvements</h2>

      {isLoading && <LoadingState message="Chargement des mouvements..." />}
      {isError && <ErrorState onRetry={() => refetch()} />}

      {data && data.items.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
          <ArrowLeftRight className="h-6 w-6 text-primary" />
          <p className="text-sm font-medium">Aucun mouvement</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Enregistrez ici les versements en banque, les retraits et l&apos;argent pris ou remis par le
            propriétaire.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {data.items.map((movement) => {
              const Icon = MOVEMENT_TYPE_ICONS[movement.type];
              const sign = movement.type === 'OWNER_WITHDRAWAL' ? '−' : movement.type === 'OWNER_CONTRIBUTION' ? '+' : '';
              return (
                <li key={movement.id} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-700 dark:text-primary">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium sm:truncate">{MOVEMENT_TYPE_LABELS[movement.type]}</p>
                    <p className="text-xs text-muted-foreground sm:truncate">
                      {formatDay(movement.date)} · {describeAccounts(movement)}
                      {movement.note ? ` · ${movement.note}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {sign}
                    {formatMoney(movement.amount)}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="Actions" className="-mr-1.5 shrink-0">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditing(movement)}>Corriger</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
          {data.meta.total > PAGE_SIZE && (
            <Pagination
              page={data.meta.page}
              pageCount={Math.ceil(data.meta.total / data.meta.pageSize)}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <MovementFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        type={editing?.type ?? 'TRANSFER'}
        movement={editing ?? undefined}
      />
    </section>
  );
}
