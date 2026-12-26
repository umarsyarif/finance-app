import { isAxiosError } from 'axios';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { transferFields } from '@/components/finance/transfer-form';
import { counterpart, type Transaction } from '@/components/finance/transactions-list';
import { deletedIds } from '@/hooks/use-transactions';

/** Creates a deleted transaction or transfer again, under its old id: sent twice, it is saved once */
export function restoreRequest(t: Transaction): [url: string, body: object] {
  const transfer = t.transferId ? transferFields(t) : null;
  if (transfer) {
    const { fromWalletId, toWalletId, amount, received, date, note } = transfer;
    return ['/api/transfers', {
      id: t.transferId,
      fromWalletId,
      toWalletId,
      amountSent: Number(amount),
      ...(t.wallet?.currency !== counterpart(t)?.wallet.currency && { amountReceived: Number(received) }),
      date,
      ...(note && { note }),
    }];
  }
  const { id, walletId, categoryId, amount, description, note, date } = t;
  return ['/api/transactions', { id, walletId, categoryId, amount, description: description ?? undefined, note, date }];
}

async function restore(t: Transaction, onRestored: () => void) {
  const id = toast.loading('Restoring…');
  try {
    await axios.post(...restoreRequest(t));
  } catch (error) {
    const response = isAxiosError(error) ? error.response : undefined;
    // Stays: closing it by itself would lose the transaction
    toast.error("Couldn't restore", {
      id,
      description: response ? response.data?.message : 'No connection to the server',
      duration: Infinity,
      closeButton: true,
      action: { label: 'Try again', onClick: () => restore(t, onRestored) },
    });
    return;
  }
  if (!t.transferId) deletedIds.delete(t.id); // a transfer comes back with two new rows
  toast.success('Restored', { id });
  onRestored();
}

export function offerUndo(t: Transaction, onRestored: () => void): void {
  toast.message('Deleted', { duration: 6000, action: { label: 'Undo', onClick: () => restore(t, onRestored) } });
}
