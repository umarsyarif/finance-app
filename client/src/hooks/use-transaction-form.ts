import { useState, useEffect, useRef } from 'react';

import { useWallets } from './use-wallets';
import { useCategories } from './use-categories';
import { Transaction } from '../components/finance/transactions-list';
import axios from '@/lib/axios';
import { toast } from 'sonner';
import { queuePendingChange } from './use-offline';
import { toTransaction } from './use-transactions';

type TransactionType = 'INCOME' | 'EXPENSE';

interface UseTransactionFormProps {
  type?: TransactionType;
  transaction?: Transaction;
  onSuccess?: (saved?: Transaction) => void; // saved: the changed transaction, after an edit
  defaultWalletId?: string;
}

interface TransactionFormData {
  description: string; // the title: the API's name for it
  note: string;
  amount: string;
  date: string;
  walletId: string;
  categoryId: string;
}

// What POST /api/capture/photo returns (see backend capture.service TransactionDraft)
export interface TransactionDraft {
  type: TransactionType;
  amount: number;
  description: string;
  date: string;
  walletId: string;
  categoryId: string;
}

export function useTransactionForm({ type, transaction, onSuccess, defaultWalletId }: UseTransactionFormProps) {
  const [formData, setFormData] = useState<TransactionFormData>({
    description: '',
    note: '',
    amount: '',
    date: new Date().toISOString(), // Set current date/time as default
    walletId: '',
    categoryId: '',
  });
  
  // Length of the title the form was filled with, not of what is being typed
  const [filledTitleLength, setFilledTitleLength] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const { wallets, loading: loadingWallets, error: walletsError } = useWallets();
  const { categories, loading: loadingCategories, error: categoriesError, refetch: refetchCategories } = useCategories();

  // Filter categories based on transaction type
  const filteredCategories = type 
    ? categories.filter(category => category.type === type)
    : categories;

  // Populate form with transaction data for editing
  useEffect(() => {
    if (transaction) {
      // Handle missing or invalid dates by falling back to current date
      let dateValue = new Date().toISOString();
      if (transaction.date) {
        const parsedDate = new Date(transaction.date);
        if (!isNaN(parsedDate.getTime())) {
          dateValue = transaction.date; // Use the original ISO string if valid
        }
      }
      
      setFilledTitleLength(transaction.description?.length ?? 0);
      setFormData({
        description: transaction.description || '',
        note: transaction.note ?? '',
        amount: transaction.amount.toString() || '',
        walletId: transaction.walletId || '',
        categoryId: transaction.categoryId || '',
        date: dateValue,
      });
    }
  }, [transaction]);

  // New transactions start on the given wallet, else the main wallet, else the first one
  useEffect(() => {
    if (transaction) return;
    const fallback = wallets.find(w => w.isMain) ?? wallets[0];
    const walletId = wallets.some(w => w.id === defaultWalletId) ? defaultWalletId : fallback?.id;
    if (walletId) {
      setFormData(prev => (prev.walletId ? prev : { ...prev, walletId }));
    }
  }, [defaultWalletId, transaction, wallets]);



  const updateField = (field: keyof TransactionFormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  // Fill the form from an AI draft; the user still reviews it and taps Save
  const applyDraft = (draft: TransactionDraft) => {
    setFilledTitleLength(draft.description.length);
    setFormData(prev => ({
      ...prev,
      description: draft.description,
      amount: String(draft.amount),
      date: draft.date,
      walletId: draft.walletId || prev.walletId, // a bill without a wallet keeps the default
      categoryId: draft.categoryId || prev.categoryId,
    }));
    setSubmitError(null);
  };

  const validateForm = (): boolean => {
    if (!formData.description.trim()) {
      setSubmitError('Title is required');
      return false;
    }
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      setSubmitError('Valid amount is required');
      return false;
    }
    if (!formData.date) {
      setSubmitError('Date is required');
      return false;
    }
    if (!formData.walletId) {
      setSubmitError('Wallet is required');
      return false;
    }
    if (!formData.categoryId) {
      setSubmitError('Category is required');
      return false;
    }
    return true;
  };

  // The server may have saved a try whose answer was lost, so the same transaction keeps its id: a second try then saves
  // nothing new. A changed one gets another id, or the server would answer with the old one and drop the change.
  const lastTry = useRef<{ sent: string; id: string }>(undefined);

  const submitForm = async (e?: React.FormEvent) => {
    e?.preventDefault();
    
    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(false);

    try {
      const transactionData = {
        description: formData.description,
        // An update sends the note only if the user changed it: the loaded one may be stale, or unknown (old cache)
        ...(transaction && formData.note === (transaction.note ?? '') ? {} : { note: formData.note }),
        amount: parseFloat(formData.amount),
        date: formData.date, // Already in ISO format from datetime picker
        walletId: formData.walletId,
        categoryId: formData.categoryId,
      };

      const sent = JSON.stringify(transactionData);
      if (lastTry.current?.sent !== sent) lastTry.current = { sent, id: crypto.randomUUID() };
      const { id } = lastTry.current;

      let saved: Transaction | undefined;
      if (!transaction && !navigator.onLine) {
        // Offline: queue the create and sync it when the connection returns
        queuePendingChange({ type: 'CREATE_TRANSACTION', payload: transactionData, id });
        toast.info('Saved offline. It will sync when you are back online.');
      } else if (transaction) {
        // Update existing transaction
        const { data } = await axios.patch(`/api/transactions/${transaction.id}`, transactionData);
        saved = toTransaction(data.data.transaction);
      } else {
        // Create new transaction
        await axios.post('/api/transactions', { ...transactionData, id });
      }

      setSubmitSuccess(true);
      onSuccess?.(saved);
    } catch (err: any) {
      console.error('Failed to submit transaction:', err);
      setSubmitError(err.response?.data?.message || 'Failed to submit transaction');
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    formData,
    filledTitleLength,
    updateField,
    applyDraft,
    submitForm,
    isSubmitting,
    submitError,
    submitSuccess,
    wallets,
    categories: filteredCategories,
    loadingWallets,
    loadingCategories,
    walletsError,
    categoriesError,
    refetchCategories,
  };
}