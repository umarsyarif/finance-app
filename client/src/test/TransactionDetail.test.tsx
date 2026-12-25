import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { AppLayout, useAppShell } from '@/components/app-layout';
import type { Transaction } from '@/components/finance/transactions-list';
import { deletedIds } from '@/hooks/use-transactions';
import TransactionDetail from '@/pages/TransactionDetail';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('@/components/app-header', () => ({ AppHeader: () => null }));
vi.mock('@/components/finance/add-transaction-sheet', () => ({ AddTransactionSheet: () => null }));

const lunch: Transaction = {
  id: 't1', description: 'Lunch', note: null, date: '2026-12-25T03:12:00.000Z', amount: 18500, type: 'EXPENSE', walletId: 'w1', categoryId: 'c1',
  wallet: { id: 'w1', name: 'Toss Bank', currency: 'KRW' }, category: { id: 'c1', name: 'Eating out' }, transferId: null, transfer: null,
};
const transfer = (side: 'EXPENSE' | 'INCOME'): Transaction => {
  const won = { id: 'w1', name: 'Won', currency: 'KRW' };
  const rupiah = { id: 'w2', name: 'Rupiah', currency: 'IDR' };
  const out = side === 'EXPENSE';
  return {
    ...lunch, id: out ? 'out' : 'in', description: out ? 'Transfer to Rupiah' : 'Transfer from Won', type: side, amount: out ? 100000 : 1150000,
    walletId: out ? 'w1' : 'w2', wallet: out ? won : rupiah, category: { id: 'transfer', name: 'Transfer out' }, transferId: 'x1',
    transfer: { id: 'x1', note: null, transactions: [{ id: 'in', amount: 1150000, wallet: rupiah }, { id: 'out', amount: 100000, wallet: won }] },
  };
};

// What the server has for the transaction: a row, or an error. Each request gets the answer of that moment, unless `held`.
let server: Transaction | Error;
let held: (() => void)[] | null;
const failure = (status: number, message = 'x') => new AxiosError('failed', undefined, undefined, undefined, { status, data: { message } } as AxiosResponse);
const noConnection = () => new AxiosError('Network Error');
const requests = () => vi.mocked(axios.get).mock.calls.filter(([url]) => url.startsWith('/api/transactions/')).map(([url]) => url);

let raw: NavigateFunction;
const Probe = () => {
  raw = useNavigate();
  return <div data-testid="path">{useLocation().pathname}</div>;
};
const path = () => screen.getByTestId('path').textContent;
const List = () => <p>{`list version ${useAppShell().dataVersion}`}</p>;

function open(tapped?: Transaction, id = tapped?.id ?? 't1') {
  const background = { pathname: '/transactions', search: '', hash: '' };
  return render(
    <MemoryRouter initialEntries={['/', '/transactions', { pathname: `/transactions/${id}`, state: tapped && { background, transaction: tapped } }]}>
      <Probe />
      <Routes>
        <Route path="*" element={
          <AppLayout
            tabs={<><Route path="" element={<p>home</p>} /><Route path="transactions" element={<List />} /></>}
            pushed={<Route path="transactions/:id" element={<TransactionDetail />} />}
          />
        } />
      </Routes>
    </MemoryRouter>
  );
}
const page = () => within(screen.getByTestId('pushed-page'));
const heading = () => page().getByRole('heading', { level: 1 });
const button = (name: string) => page().getByRole('button', { name });
const detail = (label: string) => page().getByText(label, { exact: true }).nextElementSibling?.textContent?.replace(/\u00a0/g, ' '); // "Rp 1" has a no-break space
const settle = () => act(async () => {});
const confirm = async (name = 'Delete transaction?') =>
  act(async () => { fireEvent.click(within(await screen.findByRole('alertdialog', { name })).getByRole('button', { name: 'Delete' })); });

beforeEach(() => {
  vi.clearAllMocks();
  deletedIds.clear();
  server = lunch;
  held = null;
  vi.mocked(axios.get).mockImplementation(async (url) => {
    if (url === '/api/wallets/user') return { data: { data: { wallets: [lunch.wallet, { id: 'w2', name: 'Rupiah', currency: 'IDR' }] } } };
    if (url === '/api/categories') return { data: { data: { categories: [{ ...lunch.category, type: 'EXPENSE' }] } } };
    if (!url.startsWith('/api/transactions/')) return { data: { data: {} } };
    if (held) await new Promise<void>((resolve) => { held!.push(resolve); });
    if (server instanceof Error) throw server;
    return { data: { data: { transaction: { ...server, category: { ...server.category, type: server.type } } } } };
  });
});

afterEach(async () => {
  cleanup();
  await waitFor(() => expect(window.history.state?.sheet).toBeUndefined()); // an open sheet's history entry
});

describe('transaction page', () => {
  it('shows the tapped row at once, then the server version', async () => {
    server = { ...lunch, description: 'Lunch with Rina' };
    open(lunch);
    expect(heading()).toHaveTextContent(/^Lunch$/);
    expect(await page().findByText('Lunch with Rina')).toBe(heading());
    expect(screen.queryByRole('status')).toBeNull();
    expect(requests()).toEqual(['/api/transactions/t1']);
  });

  it('shows signed amount, title, Type, Category, Wallet and Date; the Note card only with a note', async () => {
    server = { ...lunch, note: 'Gukbap place\nnear Sinchon' };
    open({ ...lunch, note: undefined }); // cached before notes existed: unknown, not empty
    expect(screen.getByRole('region', { name: 'Lunch' })).toBe(screen.getByTestId('pushed-page'));
    expect(page().getByText('-₩18,500').className).toContain('text-expense');
    expect(detail('Type')).toBe('Expense');
    expect(detail('Category')).toBe('Eating out');
    expect(detail('Wallet')).toBe('Toss Bank');
    expect(detail('Date')).toContain('25 Dec 2026');
    expect(page().queryByText('Note')).toBeNull();
    await settle();
    expect(detail('Note')).toBe('Gukbap place\nnear Sinchon');
    expect(page().getByText(/Gukbap/).className).toContain('whitespace-pre-wrap');
  });

  it('shows an income with a plus, in the income colour', async () => {
    server = { ...lunch, type: 'INCOME' };
    open();
    await settle();
    expect(page().getByText('+₩18,500').className).toContain('text-income');
    expect(detail('Type')).toBe('Income');
  });

  it('a transaction without a title shows its category name as the heading', async () => {
    server = { ...lunch, description: null };
    open(server);
    await settle();
    expect(heading()).toHaveTextContent('Eating out');
    fireEvent.click(button('Delete transaction'));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('"Eating out" will be removed');
    expect(document.body).not.toHaveTextContent('null');
  });

  it.each(['EXPENSE', 'INCOME'] as const)('a transfer opened from its %s side shows the same From, To and both amounts', async (side) => {
    server = transfer(side);
    open(server);
    await settle();
    expect(detail('Type')).toBe('Transfer');
    expect(detail('From')).toBe('Won · ₩100,000');
    expect(detail('To')).toBe('Rupiah · Rp 1,150,000');
    expect(page().queryByText('Category')).toBeNull();
    expect(page().getByText(side === 'EXPENSE' ? '-₩100,000' : '+Rp 1,150,000').className).not.toMatch(/text-expense|text-income/);
    fireEvent.click(button('Edit'));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit transfer' }));
    expect(await sheet.findByLabelText('Received (IDR)')).toHaveValue(1150000);
    expect(sheet.getByLabelText('Amount')).toHaveValue(100000);
  });

  it('opened directly: a skeleton in a named page, then the transaction', async () => {
    held = [];
    open();
    expect(screen.getByRole('region', { name: 'Transaction' })).toBe(screen.getByTestId('pushed-page'));
    expect(page().getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(page().queryByRole('button', { name: 'Edit' })).toBeNull();
    await act(async () => held!.forEach((answer) => answer()));
    expect(heading()).toHaveTextContent('Lunch');
  });

  it('404 shows "This transaction no longer exists", even over a tapped row', async () => {
    server = failure(404);
    open(lunch);
    await settle();
    expect(heading()).toHaveTextContent('This transaction no longer exists');
    expect(screen.getByRole('region', { name: 'This transaction no longer exists' })).toBe(screen.getByTestId('pushed-page'));
    expect(page().queryByText('Lunch')).toBeNull();
    expect(page().getAllByRole('button').map((b) => b.textContent)).toEqual(['Back']);
  });

  it('no connection and nothing to show: "Connect to the internet to see this transaction"; it loads once connected', async () => {
    server = noConnection();
    open();
    await settle();
    expect(heading()).toHaveTextContent('Connect to the internet to see this transaction');
    expect(button('Back')).toBeInTheDocument();
    server = lunch;
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(heading()).toHaveTextContent('Lunch');
  });

  it('no connection with a tapped row keeps showing it', async () => {
    server = noConnection();
    open(lunch);
    await settle();
    expect(heading()).toHaveTextContent('Lunch');
    expect(button('Edit')).toBeEnabled();
  });

  it('another server error with nothing to show: "Couldn\'t load this transaction" and Try again', async () => {
    server = failure(500);
    open();
    await settle();
    expect(heading()).toHaveTextContent("Couldn't load this transaction");
    server = lunch;
    await act(async () => { fireEvent.click(button('Try again')); });
    expect(heading()).toHaveTextContent('Lunch');
  });

  it('a server version that arrives while Edit is open changes neither the form nor what counts as a change', async () => {
    held = [];
    open(lunch);
    fireEvent.click(button('Edit'));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit transaction' }));
    const title = await sheet.findByLabelText('Title');
    server = { ...lunch, description: 'From another phone' };
    await act(async () => held!.forEach((answer) => answer()));
    expect(screen.getByText('From another phone')).toBeInTheDocument();
    expect(title).toHaveValue('Lunch');
    fireEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('a transaction that turns out to be gone does not take the open Edit sheet with it', async () => {
    held = [];
    open(lunch);
    fireEvent.click(button('Edit'));
    const title = await screen.findByLabelText('Title');
    fireEvent.change(title, { target: { value: 'Typed' } });
    server = failure(404);
    await act(async () => held!.forEach((answer) => answer()));
    expect(screen.getByText('This transaction no longer exists')).toBeInTheDocument();
    expect(title).toBeInTheDocument();
    expect(title).toHaveValue('Typed');
  });

  it('saving refreshes this page and the list, once', async () => {
    open(lunch);
    await settle();
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Dinner' } });
    server = { ...lunch, description: 'Dinner' };
    vi.mocked(axios.patch).mockResolvedValue({});
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(heading()).toHaveTextContent('Dinner');
    expect(screen.getByText('list version 1')).toBeInTheDocument();
    expect(requests()).toHaveLength(2);
  });

  it.each([
    ['transaction', lunch, '/api/transactions/t1', ['t1']],
    ['transfer', transfer('INCOME'), '/api/transfers/x1', ['in', 'out']],
  ])('delete calls the right route for a %s, then notifies and goes back', async (kind, row, url, gone) => {
    vi.mocked(axios.delete).mockResolvedValue({});
    server = row;
    open(row);
    await settle();
    fireEvent.click(button(`Delete ${kind}`));
    server = failure(404);
    await confirm(`Delete ${kind}?`);
    await waitFor(() => expect(screen.queryByTestId('pushed-page')).toBeNull());
    expect(vi.mocked(axios.delete).mock.calls).toEqual([[url]]);
    expect(path()).toBe('/transactions');
    expect(screen.getByText('list version 1')).toBeInTheDocument();
    expect([...deletedIds].sort()).toEqual(gone); // the lists leave these out
    expect(requests()).toHaveLength(1); // the page does not ask for it again while it leaves

    held = []; // the browser's Forward: at once, not after an answer
    act(() => raw(1));
    expect(heading()).toHaveTextContent('This transaction no longer exists');
    expect(page().queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('a delete that completes after the user has gone back does not go back again', async () => {
    let done!: () => void;
    vi.mocked(axios.delete).mockReturnValue(new Promise((resolve) => { done = () => resolve({}); }));
    open(lunch);
    await settle();
    fireEvent.click(button('Delete transaction'));
    await confirm();
    act(() => raw(-1));
    expect(path()).toBe('/transactions');
    await act(async () => { done(); await new Promise((r) => setTimeout(r, 300)); });
    expect(path()).toBe('/transactions');
    expect(screen.getByText('list version 1')).toBeInTheDocument();
  });

  it('a failed delete keeps the page and shows the server message', async () => {
    vi.mocked(axios.delete).mockRejectedValueOnce(failure(409, 'Edit this in the transfer')).mockRejectedValueOnce(noConnection());
    open(lunch);
    await settle();
    fireEvent.click(button('Delete transaction'));
    await confirm();
    expect(toast.error).toHaveBeenLastCalledWith('Edit this in the transfer');
    await confirm();
    expect(toast.error).toHaveBeenLastCalledWith("Couldn't delete this transaction. Try again.");
    expect(path()).toBe('/transactions/t1');
    expect(screen.getByText('list version 0')).toBeInTheDocument();
    expect(deletedIds.size).toBe(0);
  });

  it('asks for exactly the id in the address', async () => {
    server = failure(404);
    open(undefined, 'a%2F..%3Fb');
    await settle();
    expect(requests()).toEqual(['/api/transactions/a%2F..%3Fb']);
  });
});
