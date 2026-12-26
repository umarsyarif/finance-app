import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import axios from '@/lib/axios';
import { NotificationBell } from '@/components/notification-bell';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));

const count = (unreadCount: number) => vi.mocked(axios.get).mockResolvedValue({ data: { data: { notifications: [], nextCursor: null, unreadCount } } });
const Probe = () => <div data-testid="loc">{useLocation().pathname}</div>;
const ui = (refreshKey: number) => <MemoryRouter><Probe /><NotificationBell refreshKey={refreshKey} /></MemoryRouter>;
const renderBell = () => render(ui(0));

describe('notification bell', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows unread count and dot, links to /notifications', async () => {
    count(2);
    renderBell();
    const bell = await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    expect(bell.querySelector('.bg-lime')).not.toBeNull();
    fireEvent.click(bell);
    expect(screen.getByTestId('loc')).toHaveTextContent('/notifications');
  });

  it('no dot at zero', async () => {
    count(0);
    renderBell();
    const bell = await screen.findByRole('link', { name: 'Notifications' });
    expect(bell.querySelector('.bg-lime')).toBeNull();
  });

  it('refetches when the tab becomes visible', async () => {
    count(0);
    renderBell();
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
  });

  it('a data change asks once more and drops the dot', async () => {
    count(1);
    const { rerender } = renderBell();
    await screen.findByRole('link', { name: 'Notifications, 1 unread' });
    count(0);
    rerender(ui(1));
    const bell = await screen.findByRole('link', { name: 'Notifications' });
    expect(bell.querySelector('.bg-lime')).toBeNull();
    expect(axios.get).toHaveBeenCalledTimes(2);
  });
});
