import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { z } from 'zod';
import { TREASURY_ACCOUNT_TYPES, type TreasuryAccountType } from '@car-rental/shared';

import { ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import type { TreasuryAccount } from '../api/treasury.api';
import {
  useCreateTreasuryAccountMutation,
  useUpdateTreasuryAccountMutation,
} from '../hooks/use-treasury';
import { ACCOUNT_TYPE_LABELS, todayInputValue, toDateInputValue } from '../lib/treasury-labels';

// One form for both modes. The type is only chosen at creation (it decides
// which payments land there by default — see updateTreasuryAccountSchema).
const accountFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Le nom du compte est requis.')
    .max(60, 'Le nom du compte est trop long.'),
  type: z.enum(TREASURY_ACCOUNT_TYPES),
  openingBalance: z.coerce.number({ invalid_type_error: 'Saisissez un montant.' }),
  openingDate: z.string().min(1, 'Choisissez une date.'),
});
type AccountFormValues = z.infer<typeof accountFormSchema>;

type AccountFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: TreasuryAccount;
};

function buildDefaultValues(account?: TreasuryAccount): AccountFormValues {
  return {
    name: account?.name ?? '',
    type: account?.type ?? ('CASH' as TreasuryAccountType),
    // A never-confirmed opening (0 from the initial setup) starts blank so
    // the director types the real figure instead of keeping a meaningless 0.
    openingBalance: account?.openingConfirmedAt
      ? account.openingBalance
      : (undefined as unknown as number),
    openingDate: account?.openingConfirmedAt
      ? toDateInputValue(account.openingDate)
      : todayInputValue(),
  };
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiClientError ? err.message : fallback;
}

export function AccountFormDialog({ open, onOpenChange, account }: AccountFormDialogProps) {
  const isEdit = Boolean(account);
  const createMutation = useCreateTreasuryAccountMutation();
  const updateMutation = useUpdateTreasuryAccountMutation();
  const isPending = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AccountFormValues>({
    resolver: zodResolver(accountFormSchema) as Resolver<AccountFormValues>,
    defaultValues: buildDefaultValues(account),
  });

  useEffect(() => {
    if (open) reset(buildDefaultValues(account));
  }, [open, account, reset]);

  async function onSubmit(values: AccountFormValues) {
    const openingDate = new Date(values.openingDate);
    try {
      if (account) {
        await updateMutation.mutateAsync({
          id: account.id,
          input: { name: values.name, openingBalance: values.openingBalance, openingDate },
        });
        toast.success('Compte mis à jour.');
      } else {
        await createMutation.mutateAsync({ ...values, openingDate });
        toast.success('Compte créé.');
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, "Erreur lors de l'enregistrement."));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{isEdit ? `Compte « ${account?.name} »` : 'Nouveau compte'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="accountName" required>
                Nom
              </Label>
              <Input id="accountName" placeholder="Ex. : Banque BIAT" {...register('name')} />
              {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="accountType" required>
                Type
              </Label>
              <Controller
                name="type"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isEdit}>
                    <SelectTrigger id="accountType">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TREASURY_ACCOUNT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {ACCOUNT_TYPE_LABELS[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="openingBalance" required>
                Solde d&apos;ouverture (DT)
              </Label>
              <Input id="openingBalance" type="number" step="0.001" {...register('openingBalance')} />
              {errors.openingBalance && <p className="text-sm text-destructive">{errors.openingBalance.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="openingDate" required>
                À la date du
              </Label>
              <Input id="openingDate" type="date" {...register('openingDate')} />
              {errors.openingDate && <p className="text-sm text-destructive">{errors.openingDate.message}</p>}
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
