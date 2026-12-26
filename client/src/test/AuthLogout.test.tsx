import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { AuthProvider, useAuth } from '@/contexts/auth.context';
import { deletedIds, savedRows } from '@/hooks/use-transactions';
import type { Transaction } from '@/components/finance/transactions-list';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: {} } }));
vi.mock('@/services/biometric.service', () => ({ biometricService: { isSupported: async () => false, isEnabled: () => false } }));
vi.mock('@/hooks/use-offline', () => ({ clearOfflineStorage: vi.fn(), setQueueOwner: vi.fn() }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { clear: vi.fn() } }));
// Real push.service: no service worker registration at all
vi.stubGlobal('navigator', { ...navigator, userAgent: 'x', serviceWorker: { getRegistration: () => Promise.resolve(undefined), ready: new Promise(() => {}) } });

const Out = () => <button onClick={() => useAuthRef.logout()}>out</button>;
let useAuthRef: ReturnType<typeof useAuth>;
const Grab = () => { useAuthRef = useAuth(); return <Out />; };

describe('logout', () => {
  it('still calls the logout endpoint when push has no service worker', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { user: { id: 'u1' } } } });
    render(<AuthProvider><Grab /></AuthProvider>);
    await userEvent.click(await screen.findByText('out'));
    await waitFor(() => expect(axios.get).toHaveBeenCalledWith('/api/auth/logout'));
  });

  it('forgets the rows saved and deleted in this session', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { user: { id: 'u1' } } } });
    savedRows.set('t1', { id: 't1', description: 'Lunch', note: 'private', amount: 1500 } as Transaction);
    deletedIds.add('t2');
    render(<AuthProvider><Grab /></AuthProvider>);
    await userEvent.click(await screen.findByText('out'));
    await waitFor(() => expect(savedRows.size).toBe(0));
    expect(deletedIds.size).toBe(0);
  });

  it('signing out removes the messages: an Undo belongs to who deleted', async () => {
    const dismiss = vi.spyOn(toast, 'dismiss');
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { user: { id: 'u1' } } } });
    render(<AuthProvider><Grab /></AuthProvider>);
    await userEvent.click(await screen.findByText('out'));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith());
  });

  it.each([
    ['login', () => useAuthRef.login('b@example.test', 'pw')],
    ['register', () => useAuthRef.register('B', 'b@example.test', 'pw', 'pw')],
  ])('%s forgets what a save that finished after signing out has left', async (_, signIn) => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: { user: { id: 'u2' } } } });
    vi.mocked(axios.post).mockResolvedValue({});
    render(<AuthProvider><Grab /></AuthProvider>);
    await screen.findByText('out');
    savedRows.set('t1', { id: 't1', description: 'Lunch' } as Transaction);
    deletedIds.add('t2');
    await act(signIn);
    expect(savedRows.size).toBe(0);
    expect(deletedIds.size).toBe(0);
  });
});
