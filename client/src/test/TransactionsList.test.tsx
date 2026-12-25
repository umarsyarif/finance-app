import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import axios from '@/lib/axios';
import { TransactionsList } from '@/components/finance/transactions-list';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const row = {
  id: 't1', walletId: 'w1', categoryId: 'c1', amount: 1500, description: 'Lunch', date: '2026-10-01T03:00:00.000Z',
  wallet: { id: 'w1', name: 'Main', currency: 'KRW' }, category: { id: 'c1', name: 'Food', type: 'EXPENSE' }, transferId: null, transfer: null,
};
// Each request waits for its answer
let answers: { resolve: (rows: object[]) => Promise<void>; fail: () => Promise<void> }[];
const list = (refreshKey: number, month = 10) =>
  <TransactionsList walletId="w1" month={month} year={2026} currentDate={new Date(2026, month - 1, 1)} onMonthChange={() => {}} refreshKey={refreshKey} />;
const loading = () => screen.queryByRole('status', { name: 'Loading' });

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  answers = [];
  vi.mocked(axios.get).mockImplementation(() => new Promise((resolve, reject) => {
    answers.push({
      resolve: (rows) => act(async () => resolve({ data: { data: { transactions: rows, pagination: { total: rows.length } } } } as never)),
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
});
