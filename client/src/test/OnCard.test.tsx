import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from '@/lib/axios';
import Profile from '@/pages/Profile';
import { ApiTokenSettings } from '@/components/api-token-settings';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(() => new Promise(() => {})), defaults: {} } }));
vi.mock('@/contexts/auth.context', () => ({ useAuth: () => ({ user: { id: 'u1', name: 'Ada', email: 'a@example.test' }, logout: vi.fn() }) }));
vi.mock('@/contexts/theme.context', () => ({ useTheme: () => ({ theme: 'light', setTheme: vi.fn() }) }));

it('buttons and unselected chips on a card do not have the colour of the card', () => {
  render(<MemoryRouter><Profile /></MemoryRouter>);
  for (const el of [screen.getByRole('button', { name: 'Edit profile' }), screen.getByRole('radio', { name: 'Dark' })]) {
    expect(el).toHaveClass('bg-muted');
    expect(el).not.toHaveClass('bg-card');
    expect(el).not.toHaveClass('shadow-resting');
  }
  expect(screen.getByRole('radio', { name: 'Light' })).toHaveClass('bg-lime-soft');
  expect(screen.getByRole('button', { name: 'Sign out' })).toHaveClass('bg-card'); // on the page itself
});

it('the token status is valid HTML while it loads', () => {
  const error = vi.spyOn(console, 'error');
  render(<ApiTokenSettings />);
  expect(screen.getByRole('status', { name: 'Loading token status' })).toBeInTheDocument();
  expect(error).not.toHaveBeenCalled();
  expect(axios.get).toHaveBeenCalled();
});
