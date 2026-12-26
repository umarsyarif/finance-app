import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import axios from '@/lib/axios';
import { AuthProvider, useAuth } from '@/contexts/auth.context';

vi.mock('@/services/biometric.service', () => ({ biometricService: { isSupported: async () => false, isEnabled: () => false } }));

const App = () => <p>{useAuth().user ? 'the app' : 'the login page'}</p>;
const start = () => render(<AuthProvider><App /></AuthProvider>);
const failure = (status?: number) =>
  new AxiosError('failed', '', undefined, null, status ? ({ status, data: {} } as AxiosResponse) : undefined);
const me = vi.spyOn(axios, 'get');
const signedIn = { data: { data: { user: { id: 'u1' } } } };

describe('opening the app', () => {
  beforeEach(() => { me.mockReset(); });

  it.each([['no answer', undefined], ['502', 502]])('%s: "Couldn\'t connect" and "Try again", not the login page', async (_, status) => {
    me.mockRejectedValue(failure(status));
    start();
    expect(await screen.findByRole('heading', { name: "Couldn't connect" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(screen.queryByText('the login page')).toBeNull();
  });

  it('Try again opens the app once the server answers', async () => {
    me.mockRejectedValueOnce(failure()).mockRejectedValueOnce(failure()).mockResolvedValueOnce(signedIn);
    start();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('the app')).toBeInTheDocument();
  });

  it('so does the connection coming back', async () => {
    me.mockRejectedValueOnce(failure()).mockResolvedValueOnce(signedIn);
    start();
    await screen.findByRole('heading', { name: "Couldn't connect" });
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(await screen.findByText('the app')).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event('online')); }); // only while there is something to retry
    expect(me).toHaveBeenCalledTimes(2);
  });

  it('401: the login page', async () => {
    me.mockRejectedValue(failure(401));
    start();
    expect(await screen.findByText('the login page')).toBeInTheDocument();
  });
});
