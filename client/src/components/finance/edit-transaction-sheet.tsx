import { useEffect, useState } from 'react';
import { BottomSheet } from '@/components/bottom-sheet';
import { Transaction } from './transactions-list';
import { TransferForm } from './transfer-form';
import { TransactionForm } from './transaction-form';

interface EditTransactionSheetProps {
  transaction: Transaction;
  isOpen: boolean;
  onClose: () => void;
  onTransactionChange: (saved: Transaction) => void;
}

export function EditTransactionSheet({ 
  transaction, 
  isOpen, 
  onClose, 
  onTransactionChange 
}: EditTransactionSheetProps) {
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDirty(false); setSaving(false); }, [isOpen]);
  const onDirty = () => setDirty(true);

  const handleSuccess = (saved?: Transaction) => {
    onTransactionChange(saved!); // an edit always returns it
    onClose();
  };

  return (
    <BottomSheet
      open={isOpen}
      onOpenChange={onClose}
      title={transaction.transferId ? 'Edit transfer' : 'Edit transaction'}
      description="Change this transaction's details."
      dirty={dirty}
      saving={saving}
    >
      {transaction.transferId
        ? <TransferForm transaction={transaction} onSuccess={handleSuccess} onDirty={onDirty} onSaving={setSaving} />
        : <TransactionForm transaction={transaction} onSuccess={handleSuccess} submitButtonText="Save changes" onDirty={onDirty} onSaving={setSaving} />}
    </BottomSheet>
  );
}
