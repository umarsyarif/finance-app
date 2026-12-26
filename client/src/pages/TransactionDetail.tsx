import { useEffect, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { useAppShell } from '@/components/app-layout';
import { EditTransactionSheet } from '@/components/finance/edit-transaction-sheet';
import { RowsCard, TransactionTile, counterpart, transactionTitle, type Transaction } from '@/components/finance/transactions-list';
import { PillButton, PushedBar } from '@/components/page-header';
import { Bone, CardSkeleton, Loading } from '@/components/skeletons';
import { ConfirmationModal } from '@/components/ui/confirmation-modal';
import { useAuth } from '@/contexts/auth.context';
import { PUSHED_TITLE, useAppNavigate } from '@/hooks/use-app-navigate';
import { useTransaction } from '@/hooks/use-transaction';
import { deletedIds, sidesOf } from '@/hooks/use-transactions';
import { formatAmount, formatCurrency, formatDate } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

const messages = {
  missing: 'This transaction no longer exists',
  offline: 'Connect to the internet to see this transaction',
  error: "Couldn't load this transaction",
};

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-4 py-3 text-[15px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{value}</span>
    </div>
  );
}

function Details({ transaction }: { transaction: Transaction }) {
  const income = transaction.type === 'INCOME';
  const isTransfer = Boolean(transaction.transferId);
  const mine = { amount: transaction.amount, wallet: transaction.wallet };
  const other = counterpart(transaction);
  const [from, to] = income ? [other, mine] : [mine, other];
  const side = (s: typeof from) => s && `${s.wallet?.name} · ${formatCurrency(s.amount, s.wallet?.currency)}`;
  return (
    <>
      <section className="pt-4">
        <TransactionTile transaction={transaction} />
        <p className={cn('mt-4 text-2xl font-bold tabular-nums', isTransfer ? 'text-foreground' : income ? 'text-income' : 'text-expense')}>
          {formatAmount(transaction.amount, transaction.type, transaction.wallet?.currency)}
        </p>
        <h1 id={PUSHED_TITLE} className="text-[19px] font-bold leading-[1.3] [overflow-wrap:anywhere]">{transactionTitle(transaction)}</h1>
      </section>
      <RowsCard>
        <Detail label="Type" value={isTransfer ? 'Transfer' : income ? 'Income' : 'Expense'} />
        {isTransfer ? (
          <>
            <Detail label="From" value={side(from)} />
            <Detail label="To" value={side(to)} />
          </>
        ) : (
          <>
            <Detail label="Category" value={transaction.category?.name} />
            <Detail label="Wallet" value={transaction.wallet?.name} />
          </>
        )}
        <Detail label="Date" value={formatDate(transaction.date)} />
      </RowsCard>
      {/* A transfer's note is its title already */}
      {transaction.note && (
        <section className="rounded-[24px] bg-card px-5 py-4 text-[15px] shadow-resting">
          <h2 className="text-muted-foreground">Note</h2>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{transaction.note}</p>
        </section>
      )}
    </>
  );
}

export default function TransactionDetail() {
  const { id = '' } = useParams();
  const location = useLocation();
  const { back, remember } = useAppNavigate();
  const { dataVersion, notifyDataChanged } = useAppShell();
  // What the Edit sheet was opened with: a newer version that arrives meanwhile must not touch the form
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [asking, setAsking] = useState(false); // "Delete transaction?" is open
  const [deleting, setDeleting] = useState(false); // stays true once deleted: the page is on its way out
  const [deleted, setDeleted] = useState(false); // and the question is off the page
  const { user } = useAuth();
  // The history outlives a session: Back may lead to a row that somebody else opened
  const tapped: Transaction | undefined = location.state?.transaction;
  const { transaction, status, showSaved } = useTransaction(id, tapped?.userId === user?.id ? tapped : undefined, dataVersion, deleting);

  // Not sooner, or a picture of the question would slide away with the page. Never runs if the user has left already.
  useEffect(() => { if (deleted) back(); }, [deleted]); // eslint-disable-line react-hooks/exhaustive-deps

  // A reload or Forward must not start from the row as it was before a save. The Edit sheet's own history entry is on
  // top at first; `location` is a new object once it has gone.
  const unremembered = useRef(false);
  useEffect(() => {
    if (unremembered.current && remember({ transaction })) unremembered.current = false;
  }, [transaction, location]); // eslint-disable-line react-hooks/exhaustive-deps

  const kind = transaction?.transferId ? 'transfer' : 'transaction';
  const edited = editing ?? transaction;

  const remove = async (t: Transaction) => {
    setDeleting(true);
    try {
      await axios.delete(t.transferId ? `/api/transfers/${t.transferId}` : `/api/transactions/${t.id}`);
    } catch (error) {
      setDeleting(false);
      const message = isAxiosError(error) ? error.response?.data?.message : undefined;
      toast.error(message || "Couldn't delete this transaction. Try again.");
      return;
    }
    sidesOf(t).forEach((side) => deletedIds.add(side));
    setAsking(false);
    notifyDataChanged();
  };

  return (
    <>
      <PushedBar action={transaction && (
        <button
          type="button"
          onClick={() => setEditing(transaction)}
          disabled={deleting}
          className="-mr-3 h-11 rounded-full px-3 text-[15px] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          Edit
        </button>
      )} />
      {transaction ? (
        <div className="space-y-6">
          <Details transaction={transaction} />
          <PillButton className="w-full justify-center text-expense" disabled={deleting} onClick={() => setAsking(true)}>
            Delete {kind}
          </PillButton>
          <ConfirmationModal
            isOpen={asking}
            isLoading={deleting}
            onClose={() => !deleting && setAsking(false)}
            onClosed={() => deleting && setDeleted(true)}
            onConfirm={() => remove(transaction)}
            title={`Delete ${kind}?`}
            description={transaction.transferId ? 'Both sides will be removed and both wallet balances updated.' : `"${transactionTitle(transaction)}" will be removed and the wallet balance updated.`}
            confirmText="Delete"
          />
        </div>
      ) : status === 'loading' || status === 'ready' ? (
        <>
          <h1 id={PUSHED_TITLE} className="sr-only">Transaction</h1>
          <Loading className="space-y-6 pt-4">
            <div><Bone className="size-12 rounded-[14px]" /><Bone className="mt-5 h-6 w-36" /><Bone className="mt-2 h-5 w-48" /></div>
            <CardSkeleton lines={4} />
          </Loading>
        </>
      ) : (
        <div role="alert" className="space-y-4 py-12 text-center">
          <h1 id={PUSHED_TITLE} className="text-[19px] font-bold leading-[1.3]">{messages[status]}</h1>
          {status === 'error' && <PillButton onClick={notifyDataChanged}>Try again</PillButton>}
        </div>
      )}
      {edited && (
        <EditTransactionSheet
          transaction={edited}
          isOpen={editing !== null}
          onClose={() => setEditing(null)}
          onTransactionChange={(saved) => {
            showSaved(saved);
            unremembered.current = true;
            notifyDataChanged();
          }}
        />
      )}
    </>
  );
}
