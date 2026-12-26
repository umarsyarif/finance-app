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

// Opened by the bottom bar's Add button, or by a notification's link (?add= in app-layout.tsx)
export function AddTransactionSheet({ open, onOpenChange, onTransactionChange, defaultWalletId, initialDraft }: AddTransactionSheetProps) {
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDirty(false); setSaving(false); }, [open]);

  const handleSuccess = () => {
    onTransactionChange?.();
    onOpenChange(false);
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Add transaction" description="Record an expense or income." dirty={dirty} saving={saving}>
      <TransactionForm onSuccess={handleSuccess} defaultWalletId={defaultWalletId} initialDraft={initialDraft} onDirty={() => setDirty(true)} onSaving={setSaving} />
    </BottomSheet>
  );
}
