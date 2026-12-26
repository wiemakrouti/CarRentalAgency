import { useEffect, useRef } from 'react';
import type { TreasuryAccountType } from '@car-rental/shared';
import { Landmark, Wallet } from 'lucide-react';

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { useTreasuryAccountOptionsQuery } from '../hooks/use-treasury';

type AccountSelectProps = {
  value: string | undefined;
  onChange: (accountId: string) => void;
  // The account type this operation lands in by default (from the payment
  // method, or CASH for an expense). Whenever it changes — e.g. the user
  // switches the method from Espèces to Virement — the selection follows it
  // to that type's default account; the user can still pick another one.
  defaultType: TreasuryAccountType;
  label?: string;
  id?: string;
  error?: string;
};

// Picks where the money physically lands (or leaves from). Shared by every
// form that records money: payments, settling a pending payment, expenses,
// and the rental form's immediate payment.
export function AccountSelect({
  value,
  onChange,
  defaultType,
  label = 'Compte',
  id = 'accountId',
  error,
}: AccountSelectProps) {
  const { data: accounts, isLoading } = useTreasuryAccountOptionsQuery();
  const previousType = useRef<TreasuryAccountType | null>(null);

  useEffect(() => {
    if (!accounts?.length) return;
    const typeChanged = previousType.current !== null && previousType.current !== defaultType;
    previousType.current = defaultType;
    // Only an empty value is filled in: an existing record kept on a since-
    // deactivated account must not be silently moved to another one.
    if (typeChanged || !value) {
      const fallback = accounts.find((account) => account.type === defaultType) ?? accounts[0];
      if (fallback && fallback.id !== value) onChange(fallback.id);
    }
    // onChange is a fresh closure on every render (react-hook-form field).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, defaultType, value]);

  return (
    <div className="space-y-2">
      <Label htmlFor={id} required>
        {label}
      </Label>
      <Select value={value ?? ''} onValueChange={onChange} disabled={isLoading}>
        <SelectTrigger id={id}>
          <SelectValue placeholder={isLoading ? 'Chargement...' : 'Sélectionner un compte'} />
        </SelectTrigger>
        <SelectContent>
          {accounts?.map((account) => {
            const Icon = account.type === 'CASH' ? Wallet : Landmark;
            return (
              <SelectItem key={account.id} value={account.id}>
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                  {account.name}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
