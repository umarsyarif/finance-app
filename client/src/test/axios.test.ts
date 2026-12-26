import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import axios from '@/lib/axios';

const DATA = 'finance-app-offline-data';
const saved = new Map<string, string>();
const storage = { getItem: (k: string) => saved.get(k) ?? null, removeItem: (k: string) => { saved.delete(k); } };
const location = { pathname: '/transactions', href: '' };

// What the server does with one request: a status, or no answer at all
type Answer = number | 'no answer';
const answer = (config: InternalAxiosRequestConfig, result: Answer): Promise<AxiosResponse> => {
  if (result === 'no answer') return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config));
  const response = { status: result, statusText: '', data: {}, headers: {}, config };
  return result < 400 ? Promise.resolve(response) : Promise.reject(new AxiosError('failed', '', config, null, response));
};
const serve = (request: Answer[], refresh: Answer) => {
  axios.defaults.adapter = (config) => answer(config, config.url === '/api/auth/refresh' ? refresh : request.shift()!);
};

describe('a request that is answered with 401', () => {
  const adapter = axios.defaults.adapter;
  beforeEach(() => {
    saved.set(DATA, '{"a":1}');
    vi.stubGlobal('localStorage', storage); // jsdom has none under this Node
    location.href = '';
    vi.stubGlobal('location', location);
  });
  afterEach(() => {
    axios.defaults.adapter = adapter;
    vi.unstubAllGlobals();
  });

  it.each<Answer>(['no answer', 502, 500, 429])('refresh fails with %s: the saved data stays, no redirect, the request rejects', async (refresh) => {
    serve([401], refresh);
    await expect(axios.get('/api/wallets/user')).rejects.toThrow();
    expect(saved.get(DATA)).toBe('{"a":1}');
    expect(location.href).toBe('');
  });

  it.each<Answer>([401, 403])('refresh fails with %s: the saved data is removed and /login opens', async (refresh) => {
    serve([401], refresh);
    await expect(axios.get('/api/wallets/user')).rejects.toThrow();
    expect(saved.get(DATA)).toBeUndefined();
    expect(location.href).toBe('/login');
  });

  it('refresh works: the request is sent again', async () => {
    serve([401, 200], 200);
    expect((await axios.get('/api/wallets/user')).status).toBe(200);
  });

  it.each<Answer>(['no answer', 500, 403])('refresh works but the second try ends in %s: the session is fine, so nothing is lost', async (second) => {
    serve([403, second], 200);
    await expect(axios.get('/api/wallets/w1')).rejects.toThrow();
    expect(saved.get(DATA)).toBe('{"a":1}');
    expect(location.href).toBe('');
  });
});
