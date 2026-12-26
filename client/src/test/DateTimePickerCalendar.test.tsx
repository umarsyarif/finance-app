import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DateTimePicker } from '@/components/ui/datetime-picker';

// With the real calendar: DateTimePicker.test.tsx mocks it
it('tapping the day that is already chosen keeps the date', () => {
  const onSelect = vi.fn();
  render(<DateTimePicker date={new Date(2026, 11, 15, 14, 30)} onSelect={onSelect} />);
  fireEvent.click(screen.getByRole('button', { name: /December 15th, 2026/ }));
  fireEvent.click(within(screen.getByRole('grid')).getByRole('button', { name: /December 15th/ }));
  expect(onSelect).not.toHaveBeenCalledWith(undefined);
  expect(screen.getByRole('button', { name: /December 15th, 2026 at 14:30/, hidden: true })).toBeInTheDocument();
});
