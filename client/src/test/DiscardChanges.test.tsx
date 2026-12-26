import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import axios from '@/lib/axios';
import { AddTransactionSheet } from '@/components/finance/add-transaction-sheet';
import { EditTransactionSheet } from '@/components/finance/edit-transaction-sheet';
import type { Transaction } from '@/components/finance/transactions-list';
import type { TransactionDraft } from '@/hooks/use-transaction-form';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/lib/image', () => ({ downscaleImage: async () => ({ image: 'x', mimeType: 'image/jpeg' }) }));

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

const draft: TransactionDraft = { type: 'EXPENSE', amount: 500, description: 'Rent', date: '2026-03-04T05:06:00.000Z', walletId: 'w2', categoryId: 'c1' };
const coffee: Transaction = {
  id: 't1', amount: 4500, description: 'Coffee', date: '2026-03-04T05:06:00.000Z', type: 'EXPENSE', walletId: 'w1', categoryId: 'c1',
};
const toSavings: Transaction = {
  ...coffee, transferId: 'x1', wallet: { id: 'w1', name: 'Cash', currency: 'KRW' },
  transfer: { id: 'x1', note: 'Rent money', transactions: [
    { id: 't1', amount: 4500, type: 'EXPENSE', wallet: { id: 'w1', name: 'Cash', currency: 'KRW' } },
    { id: 't2', amount: 4500, type: 'INCOME', wallet: { id: 'w2', name: 'Savings', currency: 'KRW' } },
  ] },
} as unknown as Transaction;

const toRupiah: Transaction = { ...toSavings, transfer: { ...toSavings.transfer!, transactions: [
  toSavings.transfer!.transactions[0], { id: 't2', amount: 52000, wallet: { id: 'w3', name: 'Rupiah', currency: 'IDR' } },
] } };

const saved = vi.fn();
function Add({ initialDraft }: { initialDraft?: TransactionDraft }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setOpen(true)}>open</button>
      <AddTransactionSheet open={open} onOpenChange={setOpen} onTransactionChange={saved} initialDraft={initialDraft} />
    </>
  );
}
function Edit({ transaction }: { transaction: Transaction }) {
  const [open, setOpen] = useState(true);
  return <EditTransactionSheet transaction={transaction} isOpen={open} onClose={() => setOpen(false)} onTransactionChange={saved} />;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pick = async (list: string, option: string) => {
  fireEvent.click(screen.getByRole('combobox', { name: list }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
};
const pickDay = async () => {
  fireEvent.click(document.querySelector('[data-sheet-body] button[aria-haspopup="dialog"]')!);
  const days = await screen.findByRole('grid');
  fireEvent.click([...days.querySelectorAll('button')].find((b) => b.textContent === '15')!);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('grid')).toBeNull());
};
const scan = async () => {
  vi.mocked(axios.post).mockResolvedValueOnce({ data: { data: { draft } } });
  fireEvent.change(screen.getByLabelText('Scan photo'), { target: { files: [new File(['x'], 'receipt.png', { type: 'image/png' })] } });
  await screen.findByText('Filled from photo. Check before saving.');
};
const close = () => fireEvent.click(button('Close'));
const question = () => screen.queryByRole('alertdialog', { name: 'Discard changes?' });
const sheet = () => document.querySelector('[data-sheet-body]');

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(axios.get).mockImplementation(async (url) => ({ data: { data: url === '/api/categories'
    ? { categories: [{ id: 'c1', name: 'Food', type: 'EXPENSE' }, { id: 'c2', name: 'Salary', type: 'INCOME' }] }
    : { wallets: [
      { id: 'w1', name: 'Cash', currency: 'KRW', isMain: true },
      { id: 'w2', name: 'Savings', currency: 'KRW', isMain: false },
      { id: 'w3', name: 'Rupiah', currency: 'IDR', isMain: false },
    ] } } }));
});
afterEach(async () => {
  cleanup();
  await waitFor(() => expect(window.history.state?.sheet).toBeUndefined());
});

describe('closes without asking', () => {
  it.each<[string, React.ReactNode, string]>([
    ['an untouched new transaction', <Add />, 'Cash'],
    ['a new one prefilled from a bill', <Add initialDraft={draft} />, 'Savings'],
    ['an untouched edit', <Edit transaction={coffee} />, 'Cash'],
  ])('%s', async (_, ui, wallet) => {
    render(ui);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Wallet' })).toHaveTextContent(wallet)); // the defaults are in
    close();
    expect(question()).toBeNull();
    expect(sheet()).toBeNull();
  });

  it('an untouched transfer', async () => {
    render(<Edit transaction={toSavings} />);
    expect(await screen.findByRole('combobox', { name: 'To wallet' })).toHaveTextContent('Savings');
    close();
    expect(sheet()).toBeNull();
  });

  it('Add note opened and nothing typed', async () => {
    render(<Add />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add note' }));
    close();
    expect(question()).toBeNull();
    expect(sheet()).toBeNull();
  });

  it('what is already chosen, chosen again', async () => {
    render(<Edit transaction={coffee} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Food' }));
    close();
    expect(sheet()).toBeNull();
  });

  it('a photo that could not be read', async () => {
    render(<Add />);
    await screen.findByLabelText('Amount');
    vi.mocked(axios.post).mockRejectedValueOnce(new Error('no'));
    fireEvent.change(screen.getByLabelText('Scan photo'), { target: { files: [new File(['x'], 'receipt.png')] } });
    await screen.findByRole('alert');
    close();
    expect(sheet()).toBeNull();
  });
});

describe('changing asks', () => {
  const changes: Record<string, () => unknown> = {
    title: () => type('Title', 'Lunch'),
    amount: () => type('Amount', '100'),
    type: () => fireEvent.click(button('Income')),
    category: () => fireEvent.click(button('Food')),
    'new category': () => { fireEvent.click(button('New')); type('New category name', 'Books'); },
    wallet: () => pick('Wallet', 'Savings'),
    date: pickDay,
    'scanned photo': scan,
    note: () => { fireEvent.click(button('Add note')); type('Note', 'For March'); },
  };
  const transferChanges: Record<string, () => unknown> = {
    note: () => type('Note', 'For March'),
    amount: () => type('Amount', '100'),
    'from wallet': () => pick('From wallet', 'Rupiah'),
    'to wallet': () => pick('To wallet', 'Rupiah'),
    date: pickDay,
  };

  it.each(Object.keys(changes))('%s', async (what) => {
    render(<Add />);
    await screen.findByLabelText('Amount');
    await changes[what]();
    close();
    expect(question()).toBeVisible();
    expect(sheet()).not.toBeNull();
  });

  it.each(Object.keys(transferChanges))('transfer %s', async (what) => {
    render(<Edit transaction={toSavings} />);
    await screen.findByLabelText('Amount');
    await transferChanges[what]();
    close();
    expect(question()).toBeVisible();
  });

  it('transfer received', async () => {
    render(<Edit transaction={toRupiah} />);
    await screen.findByLabelText('Amount');
    type('Received (IDR)', '50000');
    close();
    expect(question()).toBeVisible();
  });

  it('a new transfer: its note', async () => {
    render(<Add />);
    fireEvent.click(await screen.findByRole('button', { name: 'Transfer' }));
    await screen.findByLabelText('Note');
    type('Note', 'For March');
    close();
    expect(question()).toBeVisible();
  });
});

it('after Discard, a new sheet starts empty and clean', async () => {
  render(<Add />);
  await screen.findByLabelText('Amount');
  type('Title', 'Lunch');
  close();
  fireEvent.click(button('Discard'));
  expect(sheet()).toBeNull();
  await waitFor(() => expect(question()).toBeNull());
  fireEvent.click(button('open'));
  expect(await screen.findByLabelText('Title')).toHaveValue('');
  close();
  expect(question()).toBeNull();
  expect(sheet()).toBeNull();
});

it('a failed save keeps the sheet open with the typed values, and closing still asks; a saved one closes without asking', async () => {
  render(<Add />);
  await screen.findByLabelText('Amount');
  type('Title', 'Lunch');
  type('Amount', '100');
  fireEvent.click(button('Food'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {}); // the hook logs a failed save
  vi.mocked(axios.post).mockRejectedValueOnce(new Error('down'));
  fireEvent.click(button('Save expense'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to submit transaction');
  log.mockRestore();
  await act(async () => {}); // the sheet hears "no longer saving" in an effect, after the alert shows
  expect(screen.getByLabelText('Title')).toHaveValue('Lunch');
  expect(screen.getByLabelText('Amount')).toHaveValue(100);
  close();
  expect(question()).toBeVisible();
  fireEvent.click(button('Keep editing'));
  await waitFor(() => expect(question()).toBeNull());

  vi.mocked(axios.post).mockResolvedValueOnce({});
  fireEvent.click(button('Save expense'));
  await waitFor(() => expect(sheet()).toBeNull());
  expect(question()).toBeNull();
  expect(saved).toHaveBeenCalledTimes(1);
});

it.each<[string, React.ReactNode, string, 'post' | 'patch']>([
  ['transaction', <Add initialDraft={draft} />, 'Save expense', 'post'],
  ['transfer', <Edit transaction={toSavings} />, 'Save transfer', 'patch'],
])('a %s cannot be closed while it saves; saved, it closes by itself', async (_, ui, save, method) => {
  render(ui);
  await waitFor(() => expect(screen.getByLabelText('Amount')).not.toHaveValue(null));
  type('Amount', '100');
  let answer!: (value: unknown) => void;
  vi.mocked(axios[method]).mockReturnValueOnce(new Promise((r) => { answer = r; }));
  fireEvent.click(button(save));
  await screen.findByRole('button', { name: 'Saving…' });
  close();
  expect(question()).toBeNull();
  expect(sheet()).not.toBeNull();
  const side = { transactionId: 't1', amount: 100, walletId: 'w1', walletName: 'Cash', currency: 'KRW' };
  await act(async () => answer({ data: { data: { transfer: { id: 'x1', date: coffee.date, note: null, from: side, to: side } } } }));
  expect(sheet()).toBeNull();
  expect(saved).toHaveBeenCalledTimes(1);
});

it('a category that is added after its sheet was discarded does not mark the next one as changed', async () => {
  render(<Add />);
  fireEvent.click(await screen.findByRole('button', { name: 'New' }));
  type('New category name', 'Books');
  let answer!: (value: unknown) => void;
  vi.mocked(axios.post).mockReturnValueOnce(new Promise((r) => { answer = r; }));
  fireEvent.click(button('Add'));
  close();
  fireEvent.click(button('Discard'));
  await waitFor(() => expect(question()).toBeNull());
  fireEvent.click(button('open'));
  await screen.findByLabelText('Amount');
  await act(async () => answer({ data: { data: { category: { id: 'c9' } } } }));
  close();
  expect(question()).toBeNull();
  expect(sheet()).toBeNull();
});
