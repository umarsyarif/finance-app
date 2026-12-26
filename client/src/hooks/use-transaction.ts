import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import axios from '@/lib/axios';
import type { Transaction } from '@/components/finance/transactions-list';
import { deletedIds, savedRows, sidesOf, toTransaction } from '@/hooks/use-transactions';

type Failure = 'missing' | 'offline' | 'error';

// One transaction: `initial` (the tapped row, maybe outdated) until the server's version arrives.
// refreshKey: change to refetch. leaving: this page deletes it, so it keeps its content until it is gone.
// For another id, mount it again (the app shell does, per path).
export function useTransaction(id: string, initial: Transaction | undefined, refreshKey: number, leaving: boolean): {
  transaction: Transaction | null;
  status: 'loading' | 'ready' | Failure;
  showSaved: (saved: Transaction) => void; // what a save returned: no need to wait for the refresh, which may fail
} {
  const [transaction, setTransaction] = useState(() => {
    // A transfer saved from its other side: this row is outdated, so wait for the server
    const outdated = initial && sidesOf(initial).some((side) => savedRows.has(side));
    return savedRows.get(id) ?? (outdated ? null : initial) ?? null;
  });
  const [failure, setFailure] = useState<Failure | null>(null);
  const latestRequest = useRef(0);

  useEffect(() => {
    if (deletedIds.has(id)) return;
    const load = async () => {
      // Only the newest request may write state, and none from before a save
      const request = ++latestRequest.current;
      const stale = () => request !== latestRequest.current;
      setFailure((f) => (f === 'missing' ? f : null));
      try {
        const { data } = await axios.get(`/api/transactions/${encodeURIComponent(id)}`);
        if (stale()) return;
        const loaded = toTransaction(data.data.transaction);
        if (savedRows.has(id)) savedRows.set(id, loaded);
        setTransaction(loaded);
        setFailure(null);
      } catch (error) {
        if (stale()) return;
        const response = isAxiosError(error) ? error.response : undefined;
        if (response?.status === 404) setTransaction(null);
        setFailure(response?.status === 404 ? 'missing' : isAxiosError(error) && !response ? 'offline' : 'error');
      }
    };
    load();
    window.addEventListener('online', load);
    return () => {
      latestRequest.current++; // eslint-disable-line react-hooks/exhaustive-deps -- a counter, not a node
      window.removeEventListener('online', load);
    };
  }, [id, refreshKey]);

  const showSaved = (saved: Transaction) => {
    latestRequest.current++;
    sidesOf(saved).forEach((side) => savedRows.delete(side)); // an earlier save from the other side
    savedRows.set(id, saved);
    setTransaction(saved);
    setFailure(null);
  };

  if (deletedIds.has(id) && !leaving) return { transaction: null, status: 'missing', showSaved };
  // A failed refresh keeps what is on screen
  return { transaction, status: transaction ? 'ready' : failure ?? 'loading', showSaved };
}
