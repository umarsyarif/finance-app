import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import axios from '@/lib/axios';
import type { Transaction } from '@/components/finance/transactions-list';
import { deletedIds, toTransaction } from '@/hooks/use-transactions';

type Failure = 'missing' | 'offline' | 'error';

// One transaction: `initial` (the tapped row, maybe outdated) until the server's version arrives.
// refreshKey: change to refetch. For another id, mount it again (the app shell does, per path).
export function useTransaction(id: string, initial: Transaction | undefined, refreshKey: number): {
  transaction: Transaction | null;
  status: 'loading' | 'ready' | Failure;
} {
  const deleted = deletedIds.has(id);
  const [transaction, setTransaction] = useState(deleted ? null : initial ?? null);
  const [failure, setFailure] = useState<Failure | null>(deleted ? 'missing' : null);

  useEffect(() => {
    if (deletedIds.has(id)) return; // also right after the delete: the page keeps its content while it leaves
    let stale = false;
    const load = async () => {
      setFailure((f) => (f === 'missing' ? f : null));
      try {
        const { data } = await axios.get(`/api/transactions/${encodeURIComponent(id)}`);
        if (stale) return;
        setTransaction(toTransaction(data.data.transaction));
        setFailure(null);
      } catch (error) {
        if (stale) return;
        const response = isAxiosError(error) ? error.response : undefined;
        if (response?.status === 404) setTransaction(null);
        setFailure(response?.status === 404 ? 'missing' : isAxiosError(error) && !response ? 'offline' : 'error');
      }
    };
    load();
    window.addEventListener('online', load);
    return () => {
      stale = true;
      window.removeEventListener('online', load);
    };
  }, [id, refreshKey]);

  // A failed refresh keeps what is on screen
  return { transaction, status: transaction ? 'ready' : failure ?? 'loading' };
}
