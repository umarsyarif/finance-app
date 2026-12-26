import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { PWAPrompt } from '@/components/pwa-prompt';

let user: object | null;
vi.mock('@/contexts/auth.context', () => ({ useAuth: () => ({ user }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

let sw: EventTarget & { controller: object | null };
const takeOver = () => act(() => { sw.controller = {}; sw.dispatchEvent(new Event('controllerchange')); });
const card = () => screen.queryByText('Update Available');

beforeEach(() => {
  user = { id: 'u1' };
  sw = Object.assign(new EventTarget(), { controller: null });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: sw });
});
afterEach(() => { delete (navigator as { serviceWorker?: unknown }).serviceWorker; });

it('the first service worker is not an update, the next one is', () => {
  render(<PWAPrompt />);
  takeOver();
  expect(card()).not.toBeInTheDocument();
  takeOver();
  expect(card()).toBeInTheDocument();
});

it('with a service worker from the start, the first change is an update', () => {
  sw.controller = {};
  render(<PWAPrompt />);
  takeOver();
  expect(card()).toBeInTheDocument();
});

it('waits until the user is signed in', () => {
  sw.controller = {};
  user = null;
  const { rerender } = render(<PWAPrompt />);
  takeOver();
  expect(card()).not.toBeInTheDocument();
  user = { id: 'u1' };
  rerender(<PWAPrompt />);
  expect(card()).toBeInTheDocument();
});

it('stops listening when it goes away', () => {
  const removed = vi.spyOn(sw, 'removeEventListener');
  render(<PWAPrompt />).unmount();
  expect(removed).toHaveBeenCalledWith('controllerchange', expect.any(Function));
});
