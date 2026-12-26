import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Camera, Loader2, Plus } from 'lucide-react';
import { isAxiosError, isCancel } from 'axios';
import { Button } from '../ui/button';
import { DateTimePicker } from '../ui/datetime-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Label } from '../ui/label';
import { useTransactionForm } from '../../hooks/use-transaction-form';
import type { TransactionDraft } from '../../hooks/use-transaction-form';
import { downscaleImage } from '@/lib/image';
import { Transaction } from './transactions-list';
import { AmountField } from './amount-field';
import { CategoryIcon } from './category-icon';
import { TransferForm } from './transfer-form';
import { cn } from '@/lib/utils';
import axios from '@/lib/axios';
import { Bone, FormSkeleton, Loading } from '@/components/skeletons';

type TransactionType = 'INCOME' | 'EXPENSE';

interface TransactionFormProps {
  type?: TransactionType;
  transaction?: Transaction;
  onSuccess?: (saved?: Transaction) => void; // saved: the changed transaction, after an edit
  submitButtonText?: string;
  defaultWalletId?: string;
  initialDraft?: TransactionDraft;
  onDirty?: () => void; // the user changed something, or a photo filled the form
  onSaving?: (saving: boolean) => void;
}

// Pill used for the type switch and category choices
function ChoiceChip({ selected, className, ...props }: React.ComponentProps<'button'> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'h-11 shrink-0 rounded-full px-4 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50',
        selected ? 'bg-lime-soft text-foreground font-semibold' : 'bg-card text-muted-foreground border border-border hover:text-foreground',
        className
      )}
      {...props}
    />
  );
}

export function TransactionForm({
  type: initialType,
  transaction,
  onSuccess,
  submitButtonText,
  defaultWalletId,
  initialDraft,
  onDirty,
  onSaving,
}: TransactionFormProps) {
  const [type, setType] = useState<TransactionType | 'TRANSFER'>(initialDraft?.type ?? initialType ?? transaction?.type ?? 'EXPENSE');
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const scanId = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  useEffect(() => () => scanAbort.current?.abort(), []);
  const [noteOpen, setNoteOpen] = useState(Boolean(transaction?.note));
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const [transferSaving, setTransferSaving] = useState(false);

  const {
    formData,
    filledTitleLength,
    updateField,
    applyDraft,
    submitForm,
    isSubmitting,
    submitError,
    wallets,
    categories,
    loadingWallets,
    loadingCategories,
    walletsError,
    categoriesError,
    refetchCategories,
  } = useTransactionForm({ type: type === 'TRANSFER' ? undefined : type, transaction, onSuccess, defaultWalletId });

  // Layout effect: the sheet must know before "Saving…" shows, or closing it in that moment still asks to discard
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => onSaving?.(isSubmitting), [isSubmitting]);

  // Prefill once (e.g. from a bill reminder); the user still taps Save
  useEffect(() => {
    if (initialDraft) applyDraft(initialDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the type would take the saving form, and its error, away
  const saving = isSubmitting || transferSaving;

  // Focus inside the tap: iOS opens the keyboard for nothing later
  const openNote = () => {
    flushSync(() => setNoteOpen(true));
    noteInput.current?.focus();
  };

  const wallet = wallets.find((w) => w.id === formData.walletId);

  // For what the user does; defaults and prefills use updateField and applyDraft
  const changeField: typeof updateField = (field, value) => {
    if (value !== formData[field]) onDirty?.();
    updateField(field, value);
  };

  const switchType = (next: TransactionType | 'TRANSFER') => {
    if (next !== type) onDirty?.();
    // A scan sets the type when it finishes, which would take a transfer form, and its save, away
    if (next === 'TRANSFER') {
      scanId.current++;
      scanAbort.current?.abort();
      setScanning(false);
    }
    setType(next);
    changeField('categoryId', '');
  };

  const createCategory = async () => {
    const name = newCategory?.trim();
    if (!name) return;
    if (type === 'TRANSFER') return;
    const response = await axios.post('/api/categories', { name, type });
    await refetchCategories();
    updateField('categoryId', response.data.data.category.id); // typing its name already counted as a change
    setNewCategory(null);
  };

  // Photo → AI draft → form. Nothing is saved until the user taps Save.
  const scanPhoto = async (file: File | undefined) => {
    if (!file) return;
    scanAbort.current?.abort();
    const controller = new AbortController();
    scanAbort.current = controller;
    const id = ++scanId.current;
    const current = () => id === scanId.current;
    setScanning(true);
    setScanError(null);
    setScanned(false);
    try {
      let payload;
      try {
        payload = await downscaleImage(file);
      } catch {
        if (current()) setScanError("This image format isn't supported. Try a JPEG or PNG screenshot.");
        return;
      }
      const { data } = await axios.post('/api/capture/photo', payload, { signal: controller.signal });
      if (!current()) return;
      const draft: TransactionDraft = data.data.draft;
      onDirty?.();
      setType(draft.type);
      await refetchCategories(); // the draft may use a just-created "Other" category
      if (!current()) return;
      applyDraft(draft);
      setScanned(true);
    } catch (err) {
      if (!current() || controller.signal.aborted || isCancel(err)) return;
      setScanError((isAxiosError(err) && err.response?.data?.message) || "Couldn't read the photo. Enter the details manually.");
    } finally {
      if (current()) {
        setScanning(false);
        if (fileInput.current) fileInput.current.value = '';
      }
    }
  };

  // Adding starts in the amount, once: not after Transfer and back. It does not wait for the wallets and categories:
  // iOS opens the keyboard only during the tap (AppLayout opens the sheet inside it). preventScroll: it is still sliding up
  const loadingForm = (loadingWallets && wallets.length === 0) || (loadingCategories && categories.length === 0);
  const amountInput = useRef<HTMLInputElement>(null);
  const filled = Boolean(transaction || initialDraft);
  useLayoutEffect(() => {
    if (!filled) amountInput.current?.focus({ preventScroll: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loadingForm && filled) {
    return <Loading><FormSkeleton /></Loading>;
  }

  if ((walletsError && wallets.length === 0) || (categoriesError && categories.length === 0)) {
    return <p className="py-8 text-center text-expense">Couldn't load your data: {walletsError || categoriesError}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <div role="group" aria-label="Type" className="flex gap-2">
          <ChoiceChip className="px-3" selected={type === 'EXPENSE'} disabled={saving} onClick={() => switchType('EXPENSE')}>Expense</ChoiceChip>
          <ChoiceChip className="px-3" selected={type === 'INCOME'} disabled={saving} onClick={() => switchType('INCOME')}>Income</ChoiceChip>
          {!transaction && (
            <ChoiceChip className="px-3" selected={type === 'TRANSFER'} disabled={saving} onClick={() => switchType('TRANSFER')}>Transfer</ChoiceChip>
          )}
        </div>
        {!transaction && type !== 'TRANSFER' && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="Scan photo"
              className="sr-only"
              tabIndex={-1}
              disabled={scanning}
              onChange={(e) => scanPhoto(e.target.files?.[0])}
            />
            {/* Icon-only so Expense / Income / Transfer / Scan fit on one line at phone width */}
            <ChoiceChip aria-label="Scan" className="ml-auto flex size-11 items-center justify-center px-0" disabled={scanning || saving} onClick={() => fileInput.current?.click()}>
              {scanning ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
            </ChoiceChip>
          </>
        )}
      </div>

      {type === 'TRANSFER' ? (
        <TransferForm defaultWalletId={defaultWalletId} onSuccess={onSuccess} onDirty={onDirty} onSaving={(s) => { setTransferSaving(s); onSaving?.(s); }} />
      ) : (
      <form onSubmit={submitForm} className="space-y-6">
      <div role="status" aria-live="polite">
        {scanning && <p className="text-sm text-muted-foreground">Reading photo…</p>}
        {scanned && <p className="rounded-[20px] bg-lime-soft px-4 py-3 text-sm font-semibold">Filled from photo. Check before saving.</p>}
      </div>
      {scanError && <p role="alert" className="text-sm text-expense">{scanError}</p>}

      <AmountField ref={amountInput} id="amount" label="Amount" currency={wallet?.currency} value={formData.amount} onChange={(amount) => changeField('amount', amount)} />

      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <input
          id="title"
          type="text"
          value={formData.description}
          onChange={(e) => changeField('description', e.target.value)}
          className="h-[52px] w-full rounded-[20px] border border-border bg-card px-[18px] text-[15px] outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          placeholder="What was it for?"
          maxLength={Math.max(100, filledTitleLength)} // a longer existing title stays whole. Not from the current text: an IME can type past the cap
          required
        />
      </div>

      <div className="space-y-2">
        <Label id="category-label">Category</Label>
        <div role="group" aria-labelledby="category-label" className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1">
          {loadingForm && <Loading className="flex gap-2"><Bone className="h-11 w-24" /><Bone className="h-11 w-28" /><Bone className="h-11 w-24" /></Loading>}
          {!loadingForm && categories.map((category) => (
            <ChoiceChip
              key={category.id}
              selected={formData.categoryId === category.id}
              onClick={() => changeField('categoryId', category.id)}
            >
              <span className="flex items-center gap-1.5">
                {category.icon && <CategoryIcon icon={category.icon} className="size-4" />}
                {category.name}
              </span>
            </ChoiceChip>
          ))}
          {!loadingForm && newCategory === null && (
            <ChoiceChip onClick={() => setNewCategory('')}>
              <span className="flex items-center gap-1"><Plus className="size-4" /> New</span>
            </ChoiceChip>
          )}
        </div>
        {newCategory !== null && (
          <div className="flex gap-2">
            <input
              aria-label="New category name"
              autoFocus
              value={newCategory}
              onChange={(e) => { onDirty?.(); setNewCategory(e.target.value); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); createCategory(); } }}
              placeholder="Category name"
              className="h-11 flex-1 rounded-full border border-border bg-card px-4 text-[15px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            <Button type="button" className="h-11 rounded-full px-5" onClick={createCategory}>Add</Button>
          </div>
        )}
      </div>

      <div className="grid gap-4">
        <div className="space-y-2">
          <Label>Wallet</Label>
          {/* Radix Select can emit "" while its options mount; never let that clear the wallet */}
          <Select value={formData.walletId} onValueChange={(value) => value && changeField('walletId', value)}>
            <SelectTrigger aria-label="Wallet" className="h-11 w-full rounded-full bg-card">
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {wallets.map((w) => (
                <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Date</Label>
          <DateTimePicker
            date={formData.date ? new Date(formData.date) : undefined}
            onSelect={(date) => changeField('date', date ? date.toISOString() : '')}
            placeholder="Pick a date"
            showTime={true}
            className="h-11 w-full rounded-full bg-card"
          />
        </div>
      </div>

      {noteOpen || formData.note ? (
        <div className="space-y-2">
          <Label htmlFor="note">Note</Label>
          <textarea
            id="note"
            ref={noteInput}
            rows={3}
            maxLength={1000}
            value={formData.note}
            onChange={(e) => { setNoteOpen(true); changeField('note', e.target.value); }}
            className="block w-full resize-none rounded-[20px] border border-border bg-card px-[18px] py-3 text-[15px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        </div>
      ) : transaction && transaction.note === undefined ? null : (
        <button type="button" onClick={openNote} className="flex h-11 items-center gap-1.5 rounded-full text-[15px] font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <Plus className="size-4" /> Add note
        </button>
      )}

      {submitError && <p role="alert" className="text-sm text-expense">{submitError}</p>}

      <Button type="submit" disabled={isSubmitting || scanning} className="h-[52px] w-full rounded-full text-[15px]">
        {isSubmitting ? 'Saving…' : submitButtonText ?? (type === 'INCOME' ? 'Save income' : 'Save expense')}
      </Button>
      </form>
      )}
    </div>
  );
}
