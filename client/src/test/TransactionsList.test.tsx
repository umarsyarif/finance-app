import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import axios from '@/lib/axios';
import { dayTotal, TransactionsList, type Transaction } from '@/components/finance/transactions-list';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const row = {
  id: 't1', walletId: 'w1', categoryId: 'c1', amount: 1500, description: 'Lunch', date: '2026-10-01T03:00:00.000Z',
  wallet: { id: 'w1', name: 'Main', currency: 'KRW' }, category: { id: 'c1', name: 'Food', type: 'EXPENSE' }, transferId: null, transfer: null,
};
// Each request waits for its answer
let answers: { resolve: (rows: object[], total?: number) => Promise<void>; fail: () => Promise<void> }[];
const list = (refreshKey: number, month = 10) =>
  <TransactionsList walletId="w1" month={month} year={2026} currentDate={new Date(2026, month - 1, 1)} onMonthChange={() => {}} refreshKey={refreshKey} />;
let madeRows = 0;
const made = (day: number, type: 'INCOME' | 'EXPENSE', amount: number, more: object = {}) =>
  ({ ...row, id: `m${++madeRows}`, amount, date: new Date(2026, 9, day, 12).toISOString(), category: { ...row.category, type }, ...more });
const headers = () => screen.getAllByRole('heading', { level: 2 }).map((h) =>
  [h.textContent!.replace(',', ''), ...[...h.parentElement!.children].slice(1).map((el) => el.textContent)]); // "Sun, 4 Oct" or "Sun 4 Oct", by Node version
const searchIcon = () => screen.queryByRole('button', { name: 'Search this month' });
const field = () => screen.queryByRole('searchbox', { name: 'Search this month' });
const loading = () => screen.queryByRole('status', { name: 'Loading' });

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  answers = [];
  vi.mocked(axios.get).mockImplementation(() => new Promise((resolve, reject) => {
    answers.push({
      resolve: (rows, total = rows.length) => act(async () => resolve({ data: { data: { transactions: rows, pagination: { total } } } } as never)),
      fail: () => act(async () => reject(new Error('down'))),
    });
  }));
});
afterEach(() => vi.mocked(console.error).mockRestore());

describe('TransactionsList', () => {
  it('a row is a button that opens the transaction\'s page and hands it the row', async () => {
    let at!: ReturnType<typeof useLocation>;
    const Probe = () => { at = useLocation(); return null; };
    render(<MemoryRouter initialEntries={['/transactions']}>{list(0)}<Probe /></MemoryRouter>);
    await answers[0].resolve([row]);
    fireEvent.click(screen.getByRole('button', { name: /Lunch/ }));
    expect(at.pathname).toBe('/transactions/t1');
    expect(at.state).toMatchObject({ background: { pathname: '/transactions' }, transaction: { id: 't1', description: 'Lunch', type: 'EXPENSE' } });
  });

  it('an empty month stays as it is during a refresh', async () => {
    const { rerender } = render(list(0), { wrapper: MemoryRouter });
    expect(loading()).toBeInTheDocument();
    await answers[0].resolve([]);
    expect(screen.getByText('No transactions this month.')).toBeInTheDocument();
    rerender(list(1));
    expect(answers).toHaveLength(2);
    expect(screen.getByText('No transactions this month.')).toBeInTheDocument();
    expect(loading()).not.toBeInTheDocument();
  });

  it('another month gets the skeleton, not the old rows or "No transactions"', async () => {
    const { rerender } = render(list(0), { wrapper: MemoryRouter });
    await answers[0].resolve([row]);
    expect(screen.getByText('Lunch')).toBeInTheDocument();
    rerender(list(0, 9));
    expect(screen.queryByText('Lunch')).not.toBeInTheDocument();
    expect(loading()).toBeInTheDocument();
    await answers[1].resolve([]);
    rerender(list(0, 8));
    expect(screen.queryByText('No transactions this month.')).not.toBeInTheDocument();
    expect(loading()).toBeInTheDocument();
  });

  it('Try again shows the skeleton, after a failed first load and a failed refresh of an empty month', async () => {
    const { rerender } = render(list(0), { wrapper: MemoryRouter });
    await answers[0].fail();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(loading()).toBeInTheDocument();
    await answers[1].resolve([]);
    rerender(list(1));
    await answers[2].fail();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(loading()).toBeInTheDocument();
    await answers[3].resolve([row]);
    expect(screen.getByText('Lunch')).toBeInTheDocument();
  });

  it('a day header shows its total: signed, and "₩0" without a sign', async () => {
    render(list(0), { wrapper: MemoryRouter });
    await answers[0].resolve([
      made(4, 'EXPENSE', 20000), made(4, 'INCOME', 5000),
      made(3, 'INCOME', 5000), made(3, 'EXPENSE', 90000, { transferId: 'x' }),
      made(2, 'INCOME', 700), made(2, 'EXPENSE', 700),
      made(1, 'EXPENSE', 90000, { transferId: 'y' }),
    ]);
    expect(headers()).toEqual([['Sun 4 Oct', '-₩15,000'], ['Sat 3 Oct', '+₩5,000'], ['Fri 2 Oct', '₩0'], ['Thu 1 Oct']]);
  });

  it('the total follows the search and the type filter', async () => {
    render(list(0), { wrapper: MemoryRouter });
    await answers[0].resolve([made(4, 'EXPENSE', 20000, { description: 'Lunch' }), made(4, 'EXPENSE', 300, { description: 'Bus' }), made(4, 'INCOME', 5000, { description: 'Lunch refund' })]);
    fireEvent.click(searchIcon()!);
    fireEvent.change(field()!, { target: { value: 'lunch' } });
    expect(headers()).toEqual([['Sun 4 Oct', '-₩15,000']]);
    fireEvent.click(screen.getByRole('radio', { name: /Expense/ }));
    expect(headers()).toEqual([['Sun 4 Oct', '-₩20,000']]);
  });

  it('the last loaded day has no total while more rows can be loaded, also when a filter hides that day', async () => {
    render(list(0), { wrapper: MemoryRouter });
    await answers[0].resolve([made(4, 'EXPENSE', 200), made(3, 'EXPENSE', 300), made(2, 'INCOME', 5000)], 101);
    expect(headers()).toEqual([['Sun 4 Oct', '-₩200'], ['Sat 3 Oct', '-₩300'], ['Fri 2 Oct']]);
    fireEvent.click(screen.getByRole('radio', { name: /Expense/ }));
    expect(headers()).toEqual([['Sun 4 Oct', '-₩200'], ['Sat 3 Oct', '-₩300']]);
  });

  it.each(['Close', 'Escape'])('the search icon opens a focused field; %s clears it, brings the month back and focuses the icon', async (how) => {
    render(list(0), { wrapper: MemoryRouter });
    await answers[0].resolve([row]);
    expect(field()).toBeNull();
    fireEvent.click(searchIcon()!);
    expect(field()).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Previous month' })).toBeNull();
    fireEvent.change(field()!, { target: { value: 'zzz' } });
    expect(screen.queryByText('Lunch')).toBeNull();
    if (how === 'Close') fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    else fireEvent.keyDown(field()!, { key: 'Escape' });
    expect(field()).toBeNull();
    expect(screen.getByText('Lunch')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument();
    expect(searchIcon()).toHaveFocus();
    fireEvent.click(searchIcon()!);
    expect(field()).toHaveValue('');
  });

  it('"Nothing matches." still offers Load more while there is more', async () => {
    render(list(0), { wrapper: MemoryRouter });
    await answers[0].resolve([row], 101);
    fireEvent.click(searchIcon()!);
    fireEvent.change(field()!, { target: { value: 'zzz' } });
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await answers[1].resolve([{ ...row, id: 't2', description: 'zzz' }], 2);
    expect(screen.getByRole('button', { name: /zzz/ })).toBeInTheDocument();
  });
});

describe('dayTotal', () => {
  const t = (type: 'INCOME' | 'EXPENSE', amount: number, transferId: string | null = null) => ({ type, amount, transferId }) as Transaction;
  it('is income minus expense, without transfers; null when there is nothing else', () => {
    expect(dayTotal([t('EXPENSE', 20000), t('INCOME', 5000)])).toBe(-15000);
    expect(dayTotal([t('EXPENSE', 20000), t('EXPENSE', 90000, 'x')])).toBe(-20000);
    expect(dayTotal([t('EXPENSE', 90000, 'x')])).toBeNull();
  });
});
