import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { PageTitle, PillButton, PushedBar } from '@/components/page-header';
import { BottomSheet } from '@/components/bottom-sheet';
import { BillForm } from '@/components/bills/bill-form';
import { ConfirmationModal } from '@/components/ui/confirmation-modal';
import { useAppShell } from '@/components/app-layout';
import { PUSHED_TITLE } from '@/hooks/use-app-navigate';
import { useBills, type Bill } from '@/hooks/use-bills';
import { formatCurrency } from '@/lib/format-utils';
import { CardSkeleton, Loading } from '@/components/skeletons';

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
const remindText = (d: number) => (d === 0 ? 'remind on the due day' : `remind ${d} day${d === 1 ? '' : 's'} before`);

export default function Bills() {
  const { dataVersion, notifyDataChanged } = useAppShell();
  const { bills, loading, error } = useBills(dataVersion);
  const [editing, setEditing] = useState<Bill | 'new' | null>(null);
  const [deleting, setDeleting] = useState(false); // "Delete bill?" is open
  const [removing, setRemoving] = useState(false);

  const saved = () => { setEditing(null); notifyDataChanged(); };
  const remove = async () => {
    if (editing === null || editing === 'new') return;
    setRemoving(true);
    try {
      await axios.delete(`/api/bills/${editing.id}`);
      setDeleting(false);
      saved();
    } catch {
      setDeleting(false);
      toast.error("Couldn't delete this bill");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
      <PushedBar />
      <PageTitle id={PUSHED_TITLE} eyebrow="Money" title="Bills" action={<PillButton onClick={() => setEditing('new')}><Plus />Add bill</PillButton>} />
      {error && <p role="alert" className="text-sm text-expense">{error}</p>}
      {loading && bills.length === 0 && !error && (
        <Loading className="space-y-3"><CardSkeleton lines={1} /><CardSkeleton lines={1} /><CardSkeleton lines={1} /></Loading>
      )}
      {!loading && !error && bills.length === 0 && <p className="py-8 text-center text-muted-foreground">No bills yet</p>}
      <div className="space-y-3">
        {bills.map((bill) => (
          <button
            key={bill.id}
            type="button"
            aria-label={bill.name}
            data-press="row"
            onClick={() => setEditing(bill)}
            className="block w-full rounded-[24px] bg-card p-5 text-left shadow-resting focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{bill.name}</span>
              <span className="font-bold tabular-nums">{formatCurrency(bill.amount, bill.currency)}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Every month on the {ordinal(bill.dayOfMonth)} · {remindText(bill.remindDaysBefore)}</p>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              {bill.wallet?.name ?? 'No wallet'}
              {!bill.active && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Paused</span>}
            </p>
          </button>
        ))}
      </div>
      <BottomSheet open={editing !== null} onOpenChange={() => { setEditing(null); setDeleting(false); }} title={editing === 'new' ? 'Add bill' : 'Edit bill'}>
        {editing !== null && (
          <BillForm key={editing === 'new' ? 'new' : editing.id} bill={editing === 'new' ? null : editing} onSaved={saved} onDelete={() => setDeleting(true)} />
        )}
      </BottomSheet>
      <ConfirmationModal isOpen={deleting} isLoading={removing} onClose={() => !removing && setDeleting(false)} onConfirm={remove} title="Delete bill?" description="This bill and its reminders will be removed." confirmText="Delete" />
    </>
  );
}
