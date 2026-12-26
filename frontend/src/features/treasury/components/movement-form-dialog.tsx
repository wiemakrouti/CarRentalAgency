import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import {
  createTreasuryMovementSchema,
  type CreateTreasuryMovementInput,
  type TreasuryMovementType,
} from '@car-rental/shared';

import { ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import type { TreasuryMovement } from '../api/treasury.api';
import {
  useCreateTreasuryMovementMutation,
  useTreasuryAccountOptionsQuery,
  useUpdateTreasuryMovementMutation,
} from '../hooks/use-treasury';
import {
  MOVEMENT_TYPE_ACTIONS,
  todayInputValue,
  toDateInputValue,
} from '../lib/treasury-labels';

type MovementFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The kind of movement being recorded (create mode).
  type: TreasuryMovementType;
  // Present in edit mode — its own type wins over `type`.
  movement?: TreasuryMovement;
};

function buildDefaultValues(type: TreasuryMovementType, movement?: TreasuryMovement) {
  return {
    type,
    amount: movement ? movement.amount : (undefined as unknown as number),
    // Kept as the raw YYYY-MM-DD string the date input displays; the schema
    // coerces it at submit time.
    date: (movement ? toDateInputValue(movement.date) : todayInputValue()) as unknown as Date,
    fromAccountId: movement?.fromAccountId ?? null,
    toAccountId: movement?.toAccountId ?? null,
    // No note field in the form any more; an older movement's note is kept
    // as is when it's corrected.
    note: movement?.note ?? null,
  } satisfies Partial<CreateTreasuryMovementInput>;
}

const baseResolver = zodResolver(createTreasuryMovementSchema) as Resolver<CreateTreasuryMovementInput>;

// A missing amount stops Zod before the cross-field account checks run, so
// "Depuis / Vers" errors would only appear on a second submit. Re-run the
// same schema with a placeholder amount to surface every error at once.
const movementResolver: Resolver<CreateTreasuryMovementInput> = async (values, context, options) => {
  const result = await baseResolver(values, context, options);
  if (!result.errors.amount) return result;
  const others = await baseResolver({ ...values, amount: 1 }, context, options);
  return { values: {}, errors: { ...others.errors, ...result.errors } };
};

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiClientError ? err.message : fallback;
}

// Transfer / owner withdrawal / owner contribution — one dialog, the
// account fields shown depend on the type.
export function MovementFormDialog({ open, onOpenChange, type: createType, movement }: MovementFormDialogProps) {
  const isEdit = Boolean(movement);
  const type = movement?.type ?? createType;
  const needsFrom = type === 'TRANSFER' || type === 'OWNER_WITHDRAWAL';
  const needsTo = type === 'TRANSFER' || type === 'OWNER_CONTRIBUTION';

  const { data: accounts } = useTreasuryAccountOptionsQuery(open);
  const createMutation = useCreateTreasuryMovementMutation();
  const updateMutation = useUpdateTreasuryMovementMutation();
  const isPending = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateTreasuryMovementInput>({
    resolver: movementResolver,
    defaultValues: buildDefaultValues(type, movement),
  });

  useEffect(() => {
    if (open) reset(buildDefaultValues(type, movement));
  }, [open, type, movement, reset]);

  async function onSubmit(values: CreateTreasuryMovementInput) {
    const payload = {
      ...values,
      fromAccountId: needsFrom ? values.fromAccountId : null,
      toAccountId: needsTo ? values.toAccountId : null,
      note: values.note?.trim() ? values.note.trim() : null,
    };
    try {
      if (movement) {
        // A movement's type is immutable — only the correctable fields go.
        await updateMutation.mutateAsync({
          id: movement.id,
          input: {
            amount: payload.amount,
            date: payload.date,
            fromAccountId: payload.fromAccountId,
            toAccountId: payload.toAccountId,
            note: payload.note,
          },
        });
        toast.success('Mouvement corrigé.');
      } else {
        await createMutation.mutateAsync(payload);
        toast.success(`${MOVEMENT_TYPE_ACTIONS[type]} enregistré.`);
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, "Erreur lors de l'enregistrement."));
    }
  }

  function accountField(name: 'fromAccountId' | 'toAccountId', label: string) {
    return (
      <div className="space-y-2">
        <Label htmlFor={name} required>
          {label}
        </Label>
        <Controller
          name={name}
          control={control}
          render={({ field }) => (
            <Select value={field.value ?? ''} onValueChange={field.onChange}>
              <SelectTrigger id={name}>
                <SelectValue placeholder="Sélectionner un compte" />
              </SelectTrigger>
              <SelectContent>
                {accounts?.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors[name] && <p className="text-sm text-destructive">{errors[name]?.message}</p>}
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85dvh] max-w-md flex-col"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {isEdit ? `Corriger : ${MOVEMENT_TYPE_ACTIONS[type].toLowerCase()}` : MOVEMENT_TYPE_ACTIONS[type]}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col gap-4" noValidate>
          <div className="-m-1 min-h-0 flex-1 space-y-4 overflow-y-auto p-1">
            {(needsFrom || needsTo) && (
              <div className={needsFrom && needsTo ? 'grid gap-4 sm:grid-cols-2' : undefined}>
                {needsFrom && accountField('fromAccountId', needsTo ? 'Depuis' : 'Sorti de')}
                {needsTo && accountField('toAccountId', needsFrom ? 'Vers' : 'Versé sur')}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="movementAmount" required>
                  Montant (DT)
                </Label>
                <Input
                  id="movementAmount"
                  type="number"
                  step="0.001"
                  min="0"
                  {...register('amount', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })}
                />
                {errors.amount && <p className="text-sm text-destructive">{errors.amount.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="movementDate" required>
                  Date
                </Label>
                <Input id="movementDate" type="date" {...register('date')} />
                {errors.date && <p className="text-sm text-destructive">{errors.date.message}</p>}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
