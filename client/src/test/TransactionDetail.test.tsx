import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { AppLayout, useAppShell } from '@/components/app-layout';
import type { Transaction } from '@/components/finance/transactions-list';
import { deletedIds, savedRows } from '@/hooks/use-transactions';
import { offerUndo } from '@/lib/undo-delete';
import TransactionDetail from '@/pages/TransactionDetail';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/undo-delete', () => ({ offerUndo: vi.fn() }));
vi.mock('@/contexts/auth.context', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('@/components/finance/add-transaction-sheet', () => ({ AddTransactionSheet: () => null }));

const lunch: Transaction = {
  id: 't1', userId: 'u1', description: 'Lunch', note: null, date: '2026-12-25T03:12:00.000Z', amount: 18500, type: 'EXPENSE', walletId: 'w1', categoryId: 'c1',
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
// The answer to a PATCH of a transaction
const patched = (t: Transaction) => ({ data: { data: { transaction: { ...t, wallet: { ...t.wallet, userId: 'u1' }, category: { ...t.category, type: t.type }, transfer: undefined } } } });
const noConnection = () => new AxiosError('Network Error');
const requests = () => vi.mocked(axios.get).mock.calls.filter(([url]) => url.startsWith('/api/transactions/')).map(([url]) => url);

let raw: NavigateFunction;
const Probe = () => {
  raw = useNavigate();
  return <div data-testid="path">{useLocation().pathname}</div>;
};
const path = () => screen.getByTestId('path').textContent;
const List = () => <p>{`list version ${useAppShell().dataVersion}`}</p>;

const app = (
  <>
    <Probe />
    <Routes>
      <Route path="*" element={
        <AppLayout
          tabs={<><Route path="" element={<p>home</p>} /><Route path="transactions" element={<List />} /></>}
          pushed={<Route path="transactions/:id" element={<TransactionDetail />} />}
        />
      } />
    </Routes>
  </>
);
const background = { pathname: '/transactions', search: '', hash: '' };
function open(tapped?: Transaction, id = tapped?.id ?? 't1') {
  return render(
    <MemoryRouter initialEntries={['/', '/transactions', { pathname: `/transactions/${id}`, state: tapped && { background, transaction: tapped } }]}>
      {app}
    </MemoryRouter>
  );
}
const page = () => within(screen.getByTestId('pushed-page'));
const heading = () => page().getByRole('heading', { level: 1 });
const button = (name: string) => page().getByRole('button', { name });
const detail = (label: string) => page().getByText(label, { exact: true }).nextElementSibling?.textContent?.replace(/\u00a0/g, ' '); // "Rp 1" has a no-break space
const settle = () => act(async () => {});
const remove = (kind = 'transaction') => act(async () => { fireEvent.click(button(`Delete ${kind}`)); });

beforeEach(() => {
  vi.clearAllMocks();
  deletedIds.clear();
  savedRows.clear();
  server = lunch;
  held = null;
  vi.mocked(axios.get).mockImplementation(async (url) => {
    if (url === '/api/wallets/user') return { data: { data: { wallets: [lunch.wallet, { id: 'w2', name: 'Rupiah', currency: 'IDR' }] } } };
    if (url === '/api/categories') return { data: { data: { categories: [{ ...lunch.category, type: 'EXPENSE' }] } } };
    if (!url.startsWith('/api/transactions/')) return { data: { data: {} } };
    if (held) await new Promise<void>((resolve) => { held!.push(resolve); });
    if (server instanceof Error) throw server;
    return { data: { data: { transaction: { ...server, wallet: { ...server.wallet, userId: 'u1' }, category: { ...server.category, type: server.type } } } } };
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

  // Back, after a session ended here and somebody else signed in
  it.each([['of another user', 'u2'], ['of nobody known', undefined]])('a row %s is not shown while the server answers', async (_, userId) => {
    held = [];
    open({ ...lunch, userId });
    await settle();
    expect(page().queryByText('Lunch')).toBeNull();
    expect(page().getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    server = failure(404);
    await act(async () => held!.forEach((answer) => answer()));
    expect(heading()).toHaveTextContent('This transaction no longer exists');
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
    expect(await sheet.findByLabelText('Received (IDR)')).toHaveValue('1,150,000');
    expect(sheet.getByLabelText('Amount')).toHaveValue('100,000');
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
    expect(requests()).toHaveLength(2); // on opening and after the reconnect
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
    vi.mocked(axios.patch).mockResolvedValue(patched(server));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(heading()).toHaveTextContent('Dinner');
    expect(screen.getByText('list version 1')).toBeInTheDocument();
    expect(requests()).toHaveLength(2);
  });

  // The page after a save whose refresh is slow or fails; then an edit of something else
  describe.each(['slow', 'failing'])('a save with a %s refresh', (refresh) => {
    const beforeSave = () => {
      if (refresh === 'slow') held = [];
      else server = noConnection();
    };
    const save = async (name: string) => {
      await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };

    it('shows at once, and the next edit of a transaction starts from it', async () => {
      open(lunch);
      await settle();
      beforeSave();
      const changed = { ...lunch, amount: 20000, walletId: 'w3', wallet: { id: 'w3', name: 'Cash', currency: 'KRW' } };
      vi.mocked(axios.patch).mockResolvedValue(patched(changed));
      fireEvent.click(button('Edit'));
      fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '20000' } });
      await save('Save changes');
      expect(page().getByText('-₩20,000')).toBeInTheDocument();
      expect(detail('Wallet')).toBe('Cash');

      fireEvent.click(button('Edit'));
      fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Dinner' } });
      await save('Save changes');
      expect(vi.mocked(axios.patch).mock.lastCall![1]).toMatchObject({ description: 'Dinner', amount: 20000, walletId: 'w3' });
    });

    it.each(['EXPENSE', 'INCOME'] as const)('shows at once, and the next edit of a transfer from its %s side starts from it', async (side) => {
      server = transfer(side);
      open(server);
      await settle();
      beforeSave();
      const saved = (note: string | null) => ({ data: { data: { transfer: {
        id: 'x1', date: '2026-12-24T03:00:00.000Z', note,
        from: { walletId: 'w1', walletName: 'Won', currency: 'KRW', amount: 200000, transactionId: 'out' },
        to: { walletId: 'w2', walletName: 'Rupiah', currency: 'IDR', amount: 2300000, transactionId: 'in' },
      } } } });
      vi.mocked(axios.patch).mockResolvedValueOnce(saved(null)).mockResolvedValueOnce(saved('Rent'));
      fireEvent.click(button('Edit'));
      fireEvent.change(await screen.findByLabelText('Received (IDR)'), { target: { value: '2300000' } });
      await save('Save transfer');
      expect(heading()).toHaveTextContent(side === 'EXPENSE' ? 'Transfer to Rupiah' : 'Transfer from Won');
      expect(page().getByText(side === 'EXPENSE' ? '-₩200,000' : /^\+Rp.2,300,000$/)).toBeInTheDocument();
      expect(detail('From')).toBe('Won · ₩200,000');
      expect(detail('To')).toBe('Rupiah · Rp 2,300,000');
      expect(detail('Date')).toContain('24 Dec 2026');

      fireEvent.click(button('Edit'));
      fireEvent.change(await screen.findByLabelText(/Note/), { target: { value: 'Rent' } });
      await waitFor(() => expect(screen.getByLabelText('Received (IDR)')).toHaveValue('2,300,000'));
      await save('Save transfer');
      expect(vi.mocked(axios.patch).mock.lastCall).toEqual(['/api/transfers/x1',
        { fromWalletId: 'w1', toWalletId: 'w2', amountSent: 200000, amountReceived: 2300000, date: '2026-12-24T03:00:00.000Z', note: 'Rent' }]);
      expect(heading()).toHaveTextContent('Rent');
    });

    it('opened again from a list that still has the old row, it shows what was saved', async () => {
      const { unmount } = open(lunch);
      await settle();
      beforeSave();
      vi.mocked(axios.patch).mockResolvedValue(patched({ ...lunch, amount: 20000 }));
      fireEvent.click(button('Edit'));
      fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '20000' } });
      await save('Save changes');
      unmount();
      open(lunch);
      expect(page().getByText('-₩20,000')).toBeInTheDocument();
      await settle();
    });
  });

  it.each(['slow', 'failing'])('the other side of a saved transfer waits for the server when its list row is outdated (%s)', async (refresh) => {
    savedRows.set('out', { ...transfer('EXPENSE'), amount: 200000 });
    server = transfer('INCOME');
    if (refresh === 'slow') held = [];
    else server = noConnection();
    open(transfer('INCOME'));
    await settle();
    expect(page().queryByRole('button', { name: 'Edit' })).toBeNull();
    server = { ...transfer('INCOME'), amount: 2300000 };
    held?.forEach((answer) => answer());
    held = null;
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(page().getByText(/^\+Rp.2,300,000$/)).toBeInTheDocument();
    expect(button('Edit')).toBeEnabled();
  });

  it('a transfer saved from one side and then from the other: only the last save counts', async () => {
    savedRows.set('out', { ...transfer('EXPENSE'), amount: 200000 });
    server = transfer('INCOME');
    open(server);
    await settle();
    vi.mocked(axios.patch).mockResolvedValue({ data: { data: { transfer: {
      id: 'x1', date: lunch.date, note: 'Rent',
      from: { walletId: 'w1', walletName: 'Won', currency: 'KRW', amount: 100000, transactionId: 'out' },
      to: { walletId: 'w2', walletName: 'Rupiah', currency: 'IDR', amount: 1150000, transactionId: 'in' },
    } } } });
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText(/Note/), { target: { value: 'Rent' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save transfer' })); });
    expect([...savedRows.keys()]).toEqual(['in']);
  });

  it('an answer to a request from before the save does not bring the old values back', async () => {
    held = [];
    open(lunch);
    vi.mocked(axios.patch).mockResolvedValue(patched({ ...lunch, amount: 20000 }));
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '20000' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
    await act(async () => held![0]()); // the server's answer: the old row
    expect(screen.getByText('-₩20,000')).toBeInTheDocument();
    expect(screen.queryByText('-₩18,500')).toBeNull();
  });

  it('of two overlapping requests the newer one counts, whatever order they are answered in', async () => {
    held = [];
    open(lunch);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(held).toHaveLength(2);
    server = { ...lunch, description: 'Newer' };
    await act(async () => held![1]());
    server = { ...lunch, description: 'Older' };
    await act(async () => held![0]());
    expect(heading()).toHaveTextContent('Newer');
  });

  it('after a save the history entry holds the saved row, so a reload starts from it', async () => {
    window.history.replaceState({ usr: { background, transaction: lunch }, key: 'k', idx: 3 }, '', '/transactions/t1');
    render(<BrowserRouter>{app}</BrowserRouter>);
    await settle();
    const { length } = window.history;
    // jsdom hands back the object that was pushed; a browser reads a new copy at every step
    const copy = () => window.history.replaceState(structuredClone(window.history.state), '');
    window.addEventListener('popstate', copy, { capture: true, once: true });
    vi.mocked(axios.patch).mockResolvedValue(patched({ ...lunch, amount: 20000 }));
    server = { ...lunch, amount: 20000 };
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '20000' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
    await waitFor(() => expect(window.history.state).toMatchObject({ idx: 3, usr: { background, transaction: { id: 't1', userId: 'u1', amount: 20000 } } }));
    expect(window.history.state.sheet).toBeUndefined();
    expect(window.history.length).toBeLessThanOrEqual(length + 1); // the sheet's own, now ahead of us
    expect(requests()).toHaveLength(2); // on opening and after the save
    expect(document.documentElement.dataset.nav).toBeUndefined();
    cleanup();
    window.history.replaceState(null, '', '/');
  });

  it('a page opened again while its delete runs says so when the delete completes', async () => {
    let done!: () => void;
    vi.mocked(axios.delete).mockReturnValue(new Promise((resolve) => { done = () => resolve({}); }));
    open(lunch);
    await settle();
    await remove();
    act(() => raw(-1));
    act(() => raw(1));
    await settle();
    expect(heading()).toHaveTextContent('Lunch');
    await act(async () => { done(); await new Promise((r) => setTimeout(r, 50)); });
    expect(path()).toBe('/transactions/t1');
    expect(heading()).toHaveTextContent('This transaction no longer exists');
    expect(page().queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it.each([
    ['transaction', lunch, '/api/transactions/t1', ['t1']],
    ['transfer', transfer('INCOME'), '/api/transfers/x1', ['in', 'out']],
  ])('Delete asks nothing: it calls the right route for a %s, goes back and offers Undo', async (kind, row, url, gone) => {
    vi.mocked(axios.delete).mockResolvedValue({});
    server = row;
    open(row);
    await settle();
    server = failure(404);
    await remove(kind);
    expect(screen.queryByRole('alertdialog')).toBeNull(); // asks nothing
    await waitFor(() => expect(screen.queryByTestId('pushed-page')).toBeNull());
    expect(vi.mocked(axios.delete).mock.calls).toEqual([[url]]);
    expect(path()).toBe('/transactions');
    expect(screen.getByText('list version 1')).toBeInTheDocument();
    expect([...deletedIds].sort()).toEqual(gone); // the lists leave these out
    expect(vi.mocked(offerUndo).mock.calls.map(([t]) => t.id)).toEqual([row.id]);
    act(() => vi.mocked(offerUndo).mock.calls[0][1]()); // restored
    expect(screen.getByText('list version 2')).toBeInTheDocument();
    expect(requests()).toHaveLength(1); // the page does not ask for it again while it leaves

    held = []; // the browser's Forward: at once, not after an answer
    act(() => raw(1));
    expect(heading()).toHaveTextContent('This transaction no longer exists');
    expect(page().queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('a delete that completes after the user has gone back still offers Undo, and does not go back again', async () => {
    let done!: () => void;
    vi.mocked(axios.delete).mockReturnValue(new Promise((resolve) => { done = () => resolve({}); }));
    open(lunch);
    await settle();
    await remove();
    act(() => raw(-1));
    expect(path()).toBe('/transactions');
    await act(async () => { done(); await new Promise((r) => setTimeout(r, 300)); });
    expect(path()).toBe('/transactions');
    expect(screen.getByText('list version 1')).toBeInTheDocument();
    expect(offerUndo).toHaveBeenCalledTimes(1);
  });

  it('a double tap on Delete sends one request', async () => {
    vi.mocked(axios.delete).mockReturnValue(new Promise(() => {}));
    open(lunch);
    await settle();
    await remove();
    expect(button('Delete transaction')).toBeDisabled();
    await remove();
    expect(axios.delete).toHaveBeenCalledTimes(1);
  });

  it('a delete answered with 404 counts as deleted', async () => {
    vi.mocked(axios.delete).mockRejectedValue(failure(404));
    open(lunch);
    await settle();
    await remove();
    await waitFor(() => expect(path()).toBe('/transactions'));
    expect(toast.error).not.toHaveBeenCalled();
    expect([...deletedIds]).toEqual(['t1']);
    expect(offerUndo).toHaveBeenCalledTimes(1);
  });

  it('a failed delete keeps the page and shows the server message', async () => {
    vi.mocked(axios.delete).mockRejectedValueOnce(failure(409, 'Edit this in the transfer')).mockRejectedValueOnce(noConnection());
    open(lunch);
    await settle();
    await remove();
    expect(toast.error).toHaveBeenLastCalledWith('Edit this in the transfer');
    await remove();
    expect(toast.error).toHaveBeenLastCalledWith("Couldn't delete this transaction. Try again.");
    expect(path()).toBe('/transactions/t1');
    expect(screen.getByText('list version 0')).toBeInTheDocument();
    expect(deletedIds.size).toBe(0);
    expect(offerUndo).not.toHaveBeenCalled();
  });

  it('asks for exactly the id in the address', async () => {
    server = failure(404);
    open(undefined, 'a%2F..%3Fb');
    await settle();
    expect(requests()).toEqual(['/api/transactions/a%2F..%3Fb']);
  });
});
