import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from '@/lib/axios';
import { TransactionForm } from '@/components/finance/transaction-form';
import { TransactionRow, TransactionsList, transactionTitle, type Transaction } from '@/components/finance/transactions-list';
import { toTransaction, type ApiTransaction } from '@/hooks/use-transactions';
import { queuePendingChange } from '@/hooks/use-offline';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/lib/image', () => ({ downscaleImage: async () => ({ image: 'x', mimeType: 'image/jpeg' }) }));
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
      ['/api/transactions', { id: expect.any(String), walletId: 'w1', categoryId: 'c1', amount: 100, description: 'Lunch', note: 'Near Sinchon', date }]);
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

  it('a row whose note is unknown does not offer Add note', async () => {
    await ready(<TransactionForm transaction={coffee} />);
    expect(screen.queryByRole('button', { name: 'Add note' })).toBeNull();
  });

  it.each([null, 'Near Sinchon'])('an edit that leaves the note (%s) alone does not send it', async (loaded) => {
    await ready(<TransactionForm transaction={{ ...coffee, note: loaded }} />);
    type('Amount', '100');
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body()).not.toHaveProperty('note');
  });

  it('a note added on an edit is sent', async () => {
    await ready(<TransactionForm transaction={{ ...coffee, note: null }} />);
    fireEvent.click(button('Add note'));
    type('Note', 'New');
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body().note).toBe('New');
  });

  it('a note that arrives while Edit is open shows, and stays open when cleared', async () => {
    const view = await ready(<TransactionForm transaction={{ ...coffee, note: null }} />);
    view.rerender(<TransactionForm transaction={{ ...coffee, note: 'From another device' }} />);
    expect(note()).toHaveValue('From another device');
    type('Note', '');
    expect(note()).toBeInTheDocument();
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

  it('a long title can grow back to its filled length', async () => {
    await ready(<TransactionForm transaction={{ ...coffee, description: 'x'.repeat(150) }} />);
    type('Title', 'x'.repeat(140));
    expect(title()).toHaveAttribute('maxlength', '150');
  });

  // Browsers do not enforce maxLength while an IME composes (Korean), so the cap must not follow the text
  it.each([
    ['new', <TransactionForm />, '100'],
    ['prefilled', <TransactionForm initialDraft={{ ...draft, description: 'x'.repeat(120) }} />, '120'],
  ])('the cap of a %s title does not grow with typing', async (_, ui, cap) => {
    await ready(ui);
    type('Title', 'y'.repeat(130));
    expect(title()).toHaveAttribute('maxlength', cap);
  });

  it('Scan is disabled while a save runs', async () => {
    await ready(<TransactionForm initialDraft={{ ...draft, description: 'Lunch', categoryId: 'c1' }} />);
    let answer!: (v: unknown) => void;
    vi.mocked(axios.post).mockReturnValueOnce(new Promise((r) => { answer = r; }));
    fireEvent.click(button('Save expense'));
    expect(button('Scan')).toBeDisabled();
    await act(async () => answer({}));
    expect(button('Scan')).toBeEnabled();
  });

  it('switching to Transfer cancels a running scan', async () => {
    const onDirty = vi.fn();
    await ready(<TransactionForm onDirty={onDirty} />);
    let answer!: (v: unknown) => void;
    vi.mocked(axios.post).mockReturnValueOnce(new Promise((r) => { answer = r; }));
    fireEvent.change(screen.getByLabelText('Scan photo'), { target: { files: [new File(['x'], 'receipt.png')] } });
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    fireEvent.click(button('Transfer'));
    const { signal } = vi.mocked(axios.post).mock.calls[0][2] as { signal: AbortSignal };
    expect(signal.aborted).toBe(true);
    onDirty.mockClear();
    await act(async () => answer({ data: { data: { draft: { ...draft, type: 'INCOME', description: 'Pay' } } } }));
    expect(button('Transfer')).toHaveAttribute('aria-pressed', 'true');
    expect(onDirty).not.toHaveBeenCalled();
    fireEvent.click(button('Expense'));
    expect(title()).toHaveValue('');
    expect(button('Scan')).toBeEnabled();
    expect(screen.queryByText('Reading photo…')).toBeNull();
  });

  // The server may have saved it although its answer was lost: the same id makes a second try save nothing new
  it('a second try sends the same id, also from the offline queue; a changed form is another transaction', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(axios.post).mockRejectedValue(new Error('Network Error'));
    await ready(<TransactionForm initialDraft={draft} />);
    type('Title', 'Lunch');
    fireEvent.click(button('Food'));
    const ids = () => vi.mocked(axios.post).mock.calls.map(([, sent]) => (sent as { id: string }).id);
    const save = async (times: number) => {
      fireEvent.click(button('Save expense'));
      await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(times));
      await waitFor(() => expect(button('Save expense')).toBeEnabled());
    };
    await save(1);
    await save(2);
    expect(ids()[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids()[1]).toBe(ids()[0]);

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(queuePendingChange).toHaveBeenCalledWith(expect.objectContaining({ id: ids()[0] })));

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    type('Amount', '200');
    await save(3);
    expect(ids()[2]).not.toBe(ids()[0]);
  });

  it('an offline save queues the note with the transaction', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await ready(<TransactionForm initialDraft={draft} />);
    type('Title', 'Lunch');
    fireEvent.click(button('Food'));
    fireEvent.click(button('Add note'));
    type('Note', 'Near Sinchon');
    fireEvent.click(button('Save expense'));
    expect(queuePendingChange).toHaveBeenCalledWith({ type: 'CREATE_TRANSACTION', payload: expect.objectContaining({ description: 'Lunch', note: 'Near Sinchon' }), id: expect.any(String) });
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
    expect(screen.getByLabelText('Amount')).toHaveValue(transfer ? '100' : '4,500');
  });
});

describe('the amount', () => {
  const amount = () => screen.getByLabelText('Amount');

  it('an amount with decimals is sent unchanged when only the title is edited', async () => {
    await ready(<TransactionForm transaction={{ ...coffee, amount: 48500.5 }} />);
    expect(amount()).toHaveValue('48,500.5');
    type('Title', 'Tea');
    fireEvent.click(button('Save expense'));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(body()).toMatchObject({ amount: 48500.5, description: 'Tea' });
  });

  it('Add starts with the cursor in it before the wallets and categories are there: a phone opens the keyboard only during the tap', async () => {
    const get = vi.mocked(axios.get).getMockImplementation()!;
    let load!: () => void;
    const loading = new Promise<void>((r) => { load = r; });
    vi.mocked(axios.get).mockImplementation(async (...args) => { await loading; return get(...args); });
    render(<TransactionForm />);
    expect(amount()).toHaveFocus();
    type('Amount', '700');
    await act(async () => load());
    expect(await screen.findByRole('button', { name: 'Food' })).toBeInTheDocument();
    expect(amount()).toHaveValue('700');
    expect(amount()).toHaveFocus();
  });

  it('Add starts with the cursor in it, but not again after Transfer and back', async () => {
    await ready(<TransactionForm />);
    expect(amount()).toHaveFocus();
    fireEvent.click(button('Transfer'));
    await screen.findByRole('combobox', { name: 'To wallet' });
    fireEvent.click(button('Expense'));
    expect(amount()).not.toHaveFocus();
  });

  it.each([['Edit', <TransactionForm transaction={coffee} />], ['a prefilled form', <TransactionForm initialDraft={draft} />]])('%s does not', async (_, ui) => {
    await ready(ui);
    expect(amount()).not.toHaveFocus();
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

  it('searching "null" does not match an untitled row', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { transactions: [{ ...api, description: null, note: null }], pagination: { total: 1 } } } });
    render(<TransactionsList month={3} year={2026} currentDate={new Date(date)} onMonthChange={vi.fn()} />, { wrapper: MemoryRouter });
    await screen.findByText('Food', { selector: '.font-semibold' });
    fireEvent.click(button('Search this month'));
    type('Search this month', 'null');
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument();
  });

  it('search matches title, note and category', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { transactions: [api], pagination: { total: 1 } } } });
    render(<TransactionsList month={3} year={2026} currentDate={new Date(date)} onMonthChange={vi.fn()} />, { wrapper: MemoryRouter });
    await screen.findByText('Kimbap');
    fireEvent.click(button('Search this month'));
    for (const q of ['kimb', 'sinchon', 'food']) {
      type('Search this month', q);
      expect(screen.getByText('Kimbap')).toBeInTheDocument();
    }
    type('Search this month', 'zzz');
    expect(screen.queryByText('Kimbap')).toBeNull();
  });
});
