import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from '@/lib/axios';
import { TransactionForm } from '@/components/finance/transaction-form';
import { TransactionRow, TransactionsList, transactionTitle, type Transaction } from '@/components/finance/transactions-list';
import { toTransaction, type ApiTransaction } from '@/hooks/use-transactions';
import { queuePendingChange } from '@/hooks/use-offline';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/hooks/use-offline', async (original) => ({ ...(await original<object>()), queuePendingChange: vi.fn(),
  useOffline: () => ({ isOnline: true, saveOfflineData: vi.fn(), getOfflineData: vi.fn() }),
}));

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

const date = '2026-03-04T05:06:00.000Z';
const coffee: Transaction = {
  id: 't1', amount: 4500, description: 'Coffee', date, type: 'EXPENSE', walletId: 'w1', categoryId: 'c1', category: { id: 'c1', name: 'Food' },
};
const draft = { type: 'EXPENSE' as const, amount: 100, description: '', date, walletId: 'w1', categoryId: '' };

const title = () => screen.getByLabelText('Title');
const note = () => screen.queryByLabelText('Note');
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name });
const ready = async (ui: React.ReactElement) => {
  const view = render(ui);
  await screen.findByLabelText('Amount');
  return view;
};
const body = () => vi.mocked(axios.patch).mock.calls[0][1] as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.mocked(axios.get).mockImplementation(async (url) => ({ data: { data: url === '/api/categories'
    ? { categories: [{ id: 'c1', name: 'Food', type: 'EXPENSE' }] }
    : { wallets: [{ id: 'w1', name: 'Cash', currency: 'KRW', isMain: true }, { id: 'w2', name: 'Savings', currency: 'KRW' }] } } }));
  vi.mocked(axios.post).mockResolvedValue({});
  vi.mocked(axios.patch).mockResolvedValue({});
});
afterEach(cleanup);

describe('title and note in the form', () => {
  it('Title comes after the amount and before Category; it is required', async () => {
    await ready(<TransactionForm />);
    const after = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(screen.getByLabelText('Amount'), title())).toBe(true);
    expect(after(title(), screen.getByRole('group', { name: 'Category' }))).toBe(true);
    expect(after(screen.getByRole('combobox', { name: 'Wallet' }), button('Add note'))).toBe(true);
    expect(title()).toBeRequired();
    fireEvent.submit(title().closest('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required');
  });

  it('sends description and note, and no title', async () => {
    await ready(<TransactionForm initialDraft={draft} />);
    type('Title', 'Lunch');
    fireEvent.click(button('Food'));
    fireEvent.click(button('Add note'));
    type('Note', 'Near Sinchon');
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(vi.mocked(axios.post).mock.calls[0]).toStrictEqual(
      ['/api/transactions', { walletId: 'w1', categoryId: 'c1', amount: 100, description: 'Lunch', note: 'Near Sinchon', date }]);
  });

  it('Add note opens and focuses the field', async () => {
    await ready(<TransactionForm />);
    expect(note()).toBeNull();
    fireEvent.click(button('Add note'));
    expect(note()).toHaveFocus();
    expect(note()).toHaveAttribute('maxlength', '1000');
    expect(note()).toHaveAttribute('rows', '3');
  });

  it('an existing note is already open, without focus', async () => {
    await ready(<TransactionForm transaction={{ ...coffee, note: 'Near Sinchon' }} />);
    expect(note()).toHaveValue('Near Sinchon');
    expect(note()).not.toHaveFocus();
  });

  it('clearing an existing note sends an empty string and keeps the field', async () => {
    await ready(<TransactionForm transaction={{ ...coffee, note: 'Near Sinchon' }} />);
    type('Note', '');
    expect(note()).toBeInTheDocument();
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body().note).toBe('');
  });

  it('an edit of a row cached before notes existed leaves the note alone', async () => {
    await ready(<TransactionForm transaction={coffee} />);
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body()).not.toHaveProperty('note');
  });

  it('a note typed on such a row is sent', async () => {
    await ready(<TransactionForm transaction={coffee} />);
    fireEvent.click(button('Add note'));
    type('Note', 'New');
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body().note).toBe('New');
  });

  it('a 150-character title is shown whole, can be shortened to 149 and saved', async () => {
    await ready(<TransactionForm transaction={{ ...coffee, description: 'x'.repeat(150) }} />);
    expect(title()).toHaveValue('x'.repeat(150));
    expect(title()).toHaveAttribute('maxlength', '150');
    type('Title', 'x'.repeat(149));
    expect(title()).toBeValid();
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body().description).toBe('x'.repeat(149));
  });

  it('a new title stops at 100 characters', async () => {
    await ready(<TransactionForm />);
    expect(title()).toHaveAttribute('maxlength', '100');
  });

  it('an offline save queues the note with the transaction', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await ready(<TransactionForm initialDraft={draft} />);
    type('Title', 'Lunch');
    fireEvent.click(button('Food'));
    fireEvent.click(button('Add note'));
    type('Note', 'Near Sinchon');
    fireEvent.click(button('Save expense'));
    expect(queuePendingChange).toHaveBeenCalledWith({ type: 'CREATE_TRANSACTION', payload: expect.objectContaining({ description: 'Lunch', note: 'Near Sinchon' }) });
  });

  it.each([
    ['a transaction', <TransactionForm transaction={coffee} />, 'Save expense'],
    ['a transfer', <TransactionForm />, 'Save transfer'],
  ])('the type chips are disabled while %s saves; a failure keeps the values and the error', async (kind, ui, save) => {
    await ready(ui);
    const transfer = kind === 'a transfer';
    if (transfer) {
      fireEvent.click(button('Transfer'));
      fireEvent.click(await screen.findByRole('combobox', { name: 'To wallet' }));
      fireEvent.click(await screen.findByRole('option', { name: 'Savings' }));
      type('Amount', '100');
    }
    let fail!: (e: unknown) => void;
    vi.mocked(transfer ? axios.post : axios.patch).mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    fireEvent.click(button(save));
    const chips = () => [...screen.getByRole('group', { name: 'Type' }).querySelectorAll('button')];
    chips().forEach((chip) => expect(chip).toBeDisabled());
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => fail(new Error('down')));
    log.mockRestore();
    chips().forEach((chip) => expect(chip).toBeEnabled());
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.getByLabelText('Amount')).toHaveValue(transfer ? 100 : 4500);
  });
});

describe('title and note in the list', () => {
  const api = {
    id: 't2', walletId: 'w1', categoryId: 'c1', amount: 9000, description: 'Kimbap', note: 'Near Sinchon', date, transferId: null, transfer: null,
    wallet: { id: 'w1', name: 'Cash', currency: 'KRW' }, category: { id: 'c1', name: 'Food', type: 'EXPENSE' },
  } as ApiTransaction;

  it('toTransaction keeps the note, and its absence', () => {
    expect(toTransaction(api)).toMatchObject({ description: 'Kimbap', note: 'Near Sinchon', type: 'EXPENSE' });
    expect(toTransaction({ ...api, note: undefined }).note).toBeUndefined();
  });

  it('a row without a title shows its category name, and never the note', () => {
    const untitled = { ...coffee, description: '', note: 'secret' };
    expect(transactionTitle(untitled)).toBe('Food');
    render(<TransactionRow transaction={untitled} onClick={vi.fn()} />);
    expect(screen.getByText('Food', { selector: '.font-semibold' })).toBeInTheDocument();
    expect(screen.queryByText(/secret/)).toBeNull();
  });

  it('search matches title, note and category', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { transactions: [api], pagination: { total: 1 } } } });
    render(<TransactionsList month={3} year={2026} currentDate={new Date(date)} onMonthChange={vi.fn()} />);
    await screen.findByText('Kimbap');
    for (const q of ['kimb', 'sinchon', 'food']) {
      type('Search this month', q);
      expect(screen.getByText('Kimbap')).toBeInTheDocument();
    }
    type('Search this month', 'zzz');
    expect(screen.queryByText('Kimbap')).toBeNull();
  });
});
