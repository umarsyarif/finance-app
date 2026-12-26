import { describe, expect, it, vi } from 'vitest';
import source from '../../public/push-sw.js?raw';

const origin = 'https://finance.example';

// Runs the worker's file with these open windows and taps a notification
async function tap(url: string, windows: object[]) {
  const listeners: Record<string, (event: object) => void> = {};
  const clients = { matchAll: vi.fn().mockResolvedValue(windows), openWindow: vi.fn() };
  const self = { addEventListener: (type: string, fn: (event: object) => void) => { listeners[type] = fn; }, location: { origin }, clients };
  new Function('self', source)(self);
  let done: Promise<unknown> = Promise.resolve();
  listeners.notificationclick({ notification: { close: () => {}, data: { url } }, waitUntil: (p: Promise<unknown>) => { done = p; } });
  await done;
  return clients;
}
const app = () => ({ url: `${origin}/transactions`, postMessage: vi.fn(), focus: vi.fn().mockResolvedValue(undefined), navigate: vi.fn().mockResolvedValue(undefined) });

describe('tapping a notification', () => {
  it('with the app open: sends it the link and focuses it, and never navigates or opens a window', async () => {
    const client = app();
    const clients = await tap('/?add=bill:b1', [client]);
    expect(client.postMessage).toHaveBeenCalledWith({ type: 'open-url', url: '/?add=bill:b1' });
    expect(client.focus).toHaveBeenCalled();
    expect(client.navigate).not.toHaveBeenCalled();
    expect(clients.openWindow).not.toHaveBeenCalled();
  });

  it('focus is refused: the link has still been sent', async () => {
    const client = app();
    client.focus.mockRejectedValue(new Error('not allowed'));
    await tap('/transactions?wallet=w1#x', [client]);
    expect(client.postMessage).toHaveBeenCalledWith({ type: 'open-url', url: '/transactions?wallet=w1#x' });
  });

  it('no window: opens one at the link', async () => {
    expect((await tap('/?add=new', [])).openWindow).toHaveBeenCalledWith(`${origin}/?add=new`);
  });

  it('a link to another site becomes "/"', async () => {
    const client = app();
    await tap('https://elsewhere.example/x', [client]);
    expect(client.postMessage).toHaveBeenCalledWith({ type: 'open-url', url: '/' });
  });
});
