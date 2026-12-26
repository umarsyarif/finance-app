import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { Toaster, toast } from 'sonner';
import axios from '@/lib/axios';
import type { Transaction } from '@/components/finance/transactions-list';
import { deletedIds } from '@/hooks/use-transactions';
import { offerUndo, restoreRequest } from '@/lib/undo-delete';

vi.mock('@/lib/axios', () => ({ default: { post: vi.fn() } }));

const date = '2026-12-25T03:12:00.000Z';
const won = { id: 'w1', name: 'Won', currency: 'KRW' };
const cash = { id: 'w3', name: 'Cash', currency: 'KRW' };
const rupiah = { id: 'w2', name: 'Rupiah', currency: 'IDR' };
const lunch: Transaction = {
  id: 't1', userId: 'u1', description: 'Lunch', note: 'Gukbap', date, amount: 18500, type: 'EXPENSE', walletId: 'w1', categoryId: 'c1',
  wallet: won, category: { id: 'c1', name: 'Eating out' }, transferId: null, transfer: null,
};
// A transfer's row on its EXPENSE or INCOME side
const transfer = (type: 'EXPENSE' | 'INCOME', to = rupiah, received = 1150000, note: string | null = 'Rent'): Transaction => {
  const out = type === 'EXPENSE';
  return {
    ...lunch, id: out ? 'out' : 'in', description: note ?? 'Transfer', note: null, type, amount: out ? 100000 : received, walletId: out ? 'w1' : to.id, wallet: out ? won : to,
    transferId: 'x1', transfer: { id: 'x1', note, transactions: [{ id: 'out', amount: 100000, wallet: won }, { id: 'in', amount: received, wallet: to }] },
  };
};
const sent = () => vi.mocked(axios.post).mock.calls;
const onRestored = vi.fn();
const tap = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const offer = async (t: Transaction) => {
  render(<Toaster />);
  await act(async () => offerUndo(t, onRestored));
  await screen.findByText('Deleted');
};

beforeEach(() => { vi.clearAllMocks(); deletedIds.clear(); });
afterEach(async () => {
  await act(async () => { toast.dismiss(); await new Promise((r) => setTimeout(r, 300)); }); // sonner removes them after 200ms
  cleanup();
});
HTMLElement.prototype.setPointerCapture ??= () => {}; // sonner calls it; jsdom has none

describe('restoreRequest', () => {
  it('a transaction keeps its id and details', () => {
    expect(restoreRequest(lunch)).toStrictEqual(['/api/transactions', { id: 't1', walletId: 'w1', categoryId: 'c1', amount: 18500, description: 'Lunch', note: 'Gukbap', date }]);
  });

  it('sends no title when there is none: the server refuses null', () => {
    expect(JSON.parse(JSON.stringify(restoreRequest({ ...lunch, description: null, note: null })[1]))).not.toHaveProperty('description');
  });

  it.each(['EXPENSE', 'INCOME'] as const)('a transfer is the same from its %s side', (side) => {
    expect(restoreRequest(transfer(side))).toStrictEqual(['/api/transfers', { id: 'x1', fromWalletId: 'w1', toWalletId: 'w2', amountSent: 100000, amountReceived: 1150000, date, note: 'Rent' }]);
  });

  it('one currency sends one amount, and a transfer without a note sends none', () => {
    const [, body] = restoreRequest(transfer('INCOME', cash, 100000, null));
    expect(JSON.parse(JSON.stringify(body))).toEqual({ id: 'x1', fromWalletId: 'w1', toWalletId: 'w3', amountSent: 100000, date });
  });
});

describe('offerUndo', () => {
  it('Undo sends it, takes the id off deletedIds and refreshes the lists', async () => {
    vi.mocked(axios.post).mockResolvedValue({});
    deletedIds.add('t1').add('t2');
    await offer(lunch);
    await tap('Undo');
    expect(await screen.findByText('Restored')).toBeInTheDocument();
    expect(sent()).toEqual([restoreRequest(lunch)]);
    expect([...deletedIds]).toEqual(['t2']);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('the two old rows of a restored transfer stay deleted: it has new ones', async () => {
    vi.mocked(axios.post).mockResolvedValue({});
    deletedIds.add('out').add('in');
    await offer(transfer('EXPENSE'));
    await tap('Undo');
    await screen.findByText('Restored');
    expect([...deletedIds]).toEqual(['out', 'in']);
  });

  it('says that it is restoring while the server takes its time', async () => {
    vi.mocked(axios.post).mockReturnValue(new Promise(() => {}));
    await offer(lunch);
    await tap('Undo');
    expect(await screen.findByText('Restoring…')).toBeInTheDocument();
  });

  it('a failed Undo says why and offers "Try again", which sends the same id until it works', async () => {
    vi.mocked(axios.post)
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockRejectedValueOnce(new AxiosError('failed', undefined, undefined, undefined, { status: 404, data: { message: 'Wallet or Category not found' } } as AxiosResponse))
      .mockResolvedValue({});
    deletedIds.add('t1');
    await offer(lunch);
    await tap('Undo');
    expect(await screen.findByText("Couldn't restore")).toBeInTheDocument();
    expect(screen.getByText('No connection to the server')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /close/i })).toBeInTheDocument();
    await tap('Try again');
    expect(await screen.findByText('Wallet or Category not found')).toBeInTheDocument();
    expect(onRestored).not.toHaveBeenCalled();
    expect([...deletedIds]).toEqual(['t1']);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1)); // the first message has gone
    await tap('Try again');
    expect(await screen.findByText('Restored')).toBeInTheDocument();
    expect(sent()).toEqual(Array(3).fill(restoreRequest(lunch)));
  });

  it('a failed Undo stays; "Deleted" goes after 6 seconds', async () => {
    const [message, error] = [vi.spyOn(toast, 'message'), vi.spyOn(toast, 'error')];
    vi.mocked(axios.post).mockRejectedValue(new AxiosError('Network Error'));
    await offer(lunch);
    expect(message.mock.calls[0][1]).toMatchObject({ duration: 6000 });
    await tap('Undo');
    await waitFor(() => expect(error.mock.calls[0][1]).toMatchObject({ duration: Infinity }));
  });
});
