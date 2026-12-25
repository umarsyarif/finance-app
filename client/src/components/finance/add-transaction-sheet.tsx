import { useEffect, useState } from 'react';
import { BottomSheet } from '../bottom-sheet';
import type { TransactionDraft } from '../../hooks/use-transaction-form';
import { TransactionForm } from './transaction-form';

interface AddTransactionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTransactionChange?: () => void;
  defaultWalletId?: string;
  initialDraft?: TransactionDraft;
}

// Opened from the bottom bar's Add button
export function AddTransactionSheet({ open, onOpenChange, onTransactionChange, defaultWalletId, initialDraft }: AddTransactionSheetProps) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => setDirty(false), [open]);

  const handleSuccess = () => {
    onTransactionChange?.();
    onOpenChange(false);
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Add transaction" description="Record an expense or income." dirty={dirty}>
      <TransactionForm onSuccess={handleSuccess} defaultWalletId={defaultWalletId} initialDraft={initialDraft} onDirty={() => setDirty(true)} />
    </BottomSheet>
  );
}
